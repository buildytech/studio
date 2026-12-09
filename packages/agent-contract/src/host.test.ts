import { describe, expect, test } from "bun:test"
import {
  HOST_MIN_CLIENT_PROTOCOL,
  HOST_PROTOCOL,
  DESKTOP_DOMAIN_STEPS,
  DESKTOP_EDITION_STEPS,
  DesktopDomainApplySchema,
  DesktopDomainInputSchema,
  DESKTOP_PROVISION_STEPS,
  DesktopEditionApplySchema,
  DesktopEditionInfoSchema,
  DesktopEditionInputSchema,
  DESKTOP_PROVISION_SUBSTEPS,
  DesktopProvisionInputSchema,
  DesktopProvisionSchema,
  HOST_DESKTOP_ROUTES,
  DesktopCapabilitiesSchema,
  DesktopServerModeInputSchema,
  DesktopServerSchema,
  DesktopServersSchema,
  HOST_REMOTE_ROUTES,
  HOST_SEAM_ROUTES,
  HOST_SESSION_PATH,
  AgentSettingsPatchSchema,
  AgentSettingsSchema,
  HostCapabilitiesSchema,
  HostHelloSchema,
  HostTicketSchema,
  DesktopConnectionSchema,
  DesktopConnectInputSchema,
  DesktopAdminKeySchema,
  DesktopAdminKeyExportSchema,
  HostAdminKeyHandoffSchema,
  HostUpdateStatusSchema,
  DesktopUpdateSchema,
  HostAdminKeyInputSchema,
  HostDiagnosticsSchema,
} from "./host"

describe("desktop host seam (docs/adr/0002)", () => {
  test("capabilities parse and stay additive", () => {
    const caps = HostCapabilitiesSchema.parse({
      seam: "1",
      version: "0.1.0",
      local_folder: true,
      worktrees: true,
      preview_local: true,
      agent_sandbox: true,
      templates: true,
      future_flag: true,
    })
    expect(caps.agent_sandbox).toBe(true)
  })

  test("routes are unique and carry no cloud-only paths", () => {
    const keys = HOST_SEAM_ROUTES.map((r) => `${r.method} ${r.path}`)
    expect(new Set(keys).size).toBe(keys.length)
    for (const r of HOST_SEAM_ROUTES) {
      expect(r.path.startsWith("/auth")).toBe(false)
      expect(r.path.startsWith("/operations")).toBe(false)
      expect(r.path.includes("/support")).toBe(false)
    }
    expect(HOST_SEAM_ROUTES.filter((r) => r.sse).map((r) => r.path)).toEqual([
      "/projects/:id/agent/sessions/:sid/events",
    ])
  })

  test("agent settings: the additive /me/agents routes and body", () => {
    const keys = HOST_SEAM_ROUTES.map((r) => `${r.method} ${r.path}`)
    expect(keys).toContain("GET /me/agents")
    expect(keys).toContain("PUT /me/agents")
    const s = AgentSettingsSchema.parse({
      default: "pi",
      hiddenModels: [],
      agents: [
        { runtime: "pi", label: "Pi", enabled: true, status: "ready", detail: "", modelSource: "own-keys", models: [{ id: "a/b", label: "B", provider: "a", hidden: false }], future: 1 },
        {
          runtime: "cursor-sdk", label: "Cursor", enabled: false, status: "missing_bridge", detail: "no bridge", modelSource: "runtime", models: [],
          credential: { providerId: "cursor", label: "Cursor", saved: false },
        },
      ],
    })
    expect(s.agents[1]!.credential?.saved).toBe(false)
    expect(() => AgentSettingsSchema.parse({ ...s, agents: [{ ...s.agents[0]!, status: "broken" }] })).toThrow()
    expect(AgentSettingsPatchSchema.parse({ default: "pi" })).toEqual({ default: "pi" })
  })

  test("remote routes are the app's own: hello, the ticket, the admin key handoff and the update, apart from the Studio's", () => {
    const seam = new Set(HOST_SEAM_ROUTES.map((r) => `${r.method} ${r.path}`))
    expect(HOST_REMOTE_ROUTES.map((r) => `${r.method} ${r.path}`)).toEqual(["GET /host/hello", "POST /auth/ticket", "PUT /host/admin-key", "POST /host/update", "GET /host/update/status"])
    for (const r of HOST_REMOTE_ROUTES) expect(seam.has(`${r.method} ${r.path}`)).toBe(false)
    expect(HOST_SESSION_PATH.startsWith("/runtime")).toBe(false)
    expect(HOST_MIN_CLIENT_PROTOCOL).toBeLessThanOrEqual(HOST_PROTOCOL)
  })

  test("hello and ticket parse", () => {
    const hello = HostHelloSchema.parse({
      seam: "1",
      serverVersion: "0.2.0",
      instanceId: "0123456789abcdef0123",
      protocol: 1,
      minClientProtocol: 1,
      previewPort: 18121,
      capabilities: {
        seam: "1",
        version: "0.2.0",
        local_folder: true,
        worktrees: true,
        preview_local: true,
        agent_sandbox: true,
        templates: true,
      },
    })
    expect(hello.capabilities.agent_sandbox).toBe(true)
    expect(() => HostTicketSchema.parse({ ticket: "short", expiresAt: "x" })).toThrow()
  })

  test("desktop routes are the app's own and collide with nothing", () => {
    const others = new Set([...HOST_SEAM_ROUTES, ...HOST_REMOTE_ROUTES].map((r) => `${r.method} ${r.path}`))
    for (const r of HOST_DESKTOP_ROUTES) {
      expect(r.path.startsWith("/desktop/")).toBe(true)
      expect(others.has(`${r.method} ${r.path}`)).toBe(false)
    }
  })

  test("saved servers (ADR 0023 in vibechat-desktop) parse and carry no secret", () => {
    const list = DesktopServersSchema.parse({
      multiServer: true,
      servers: [
        { id: "a1b2c3d4e5f60718", label: "EU stand", address: "srv.example", user: "vibechat-tunnel", hostKeyFingerprint: "", tokenSaved: true, current: true, connected: false },
      ],
    })
    expect(list.servers[0].label).toBe("EU stand")
    expect(Object.keys(DesktopServerSchema.shape).some((k) => /token$|secret|password/i.test(k))).toBe(false)
    expect(DesktopCapabilitiesSchema.parse({ multiServer: false, manageServers: true }).multiServer).toBe(false)
    expect(DesktopServerModeInputSchema.parse({ multiServer: false }).multiServer).toBe(false)
    expect(DesktopConnectInputSchema.parse({ address: "srv.example", user: "u", id: "a1b2c3d4e5f60718" }).id).toBe("a1b2c3d4e5f60718")
    expect(() => DesktopConnectInputSchema.parse({ address: "srv.example", user: "u", label: "x".repeat(65) })).toThrow()
    const paths = HOST_DESKTOP_ROUTES.map((r) => `${r.method} ${r.path}`)
    for (const p of ["GET /desktop/capabilities", "GET /desktop/servers", "PUT /desktop/servers/mode"]) expect(paths).toContain(p)
  })

  test("desktop connection parses both modes", () => {
    const local = DesktopConnectionSchema.parse({ mode: "local", appVersion: "0.1.6", appProtocol: 1, sshPublicKey: "ssh-ed25519 AAAA vibechat" })
    expect(local.target).toBeUndefined()
    const remote = DesktopConnectionSchema.parse({
      mode: "remote",
      appVersion: "0.1.6",
      appProtocol: 1,
      sshPublicKey: "ssh-ed25519 AAAA vibechat",
      target: { address: "srv.example", user: "vibechat-tunnel", hostKeyFingerprint: "SHA256:x", tokenSaved: true },
      server: { version: "0.1.5", protocol: 1, minClientProtocol: 1, instanceId: "0123456789abcdef" },
      serverOutdated: true,
    })
    expect(remote.serverOutdated).toBe(true)
    expect(() => DesktopConnectInputSchema.parse({ address: "", user: "u" })).toThrow()
  })

  test("setup wizard: twelve steps in order, progress and input parse", () => {
    expect([...DESKTOP_PROVISION_STEPS]).toEqual(["connect", "preflight", "incus", "container", "server", "edition", "egress", "token", "tunnel", "verify", "lockdown", "domain"])
    const p = DesktopProvisionSchema.parse({
      state: "failed",
      steps: DESKTOP_PROVISION_STEPS.map((id, i) => ({ id, state: i < 2 ? "done" : i === 2 ? "failed" : "pending" })),
      address: "203.0.113.5",
      rollbackSeconds: 300,
      problem: { code: "unsupported", message: "Debian 13 is required" },
      startedAt: 1_700_000_000_000,
      now: 1_700_000_065_000,
      log: [{ at: 1_700_000_000_000, text: "remote: setup of 203.0.113.5 started" }],
    })
    expect(p.steps).toHaveLength(12)
    expect(() => DesktopProvisionSchema.parse({ ...p, now: undefined })).toThrow()
    expect(() => DesktopProvisionSchema.parse({ ...p, log: Array.from({ length: 201 }, () => ({ at: 1, text: "x" })) })).toThrow()
    expect(() => DesktopProvisionSchema.parse({ ...p, steps: [{ id: "reboot", state: "done" }] })).toThrow()
    // Substeps of incus and container, with their times.
    expect([...DESKTOP_PROVISION_SUBSTEPS.incus, ...DESKTOP_PROVISION_SUBSTEPS.container]).toEqual([
      "apt-update", "install-packages", "admin-init", "storage-pool", "bridge", "profile", "launch-image", "wait-dns",
    ])
    const withSubs = DesktopProvisionSchema.parse({
      ...p,
      steps: p.steps.map((s) => (s.id === "incus" ? { ...s, startedAt: 1, endedAt: 2, subs: [{ id: "apt-update", state: "done", startedAt: 1, endedAt: 2 }] } : s)),
    })
    expect(withSubs.steps[2]!.subs?.[0]?.id).toBe("apt-update")
    expect(() => DesktopProvisionSchema.parse({ ...p, steps: [{ id: "incus", state: "running", subs: [{ id: "reboot", state: "done" }] }] })).toThrow()
    expect(DesktopProvisionInputSchema.parse({ address: "203.0.113.5", password: "pw" }).rootPublicKey).toBeUndefined()
    expect(() => DesktopProvisionInputSchema.parse({ address: "203.0.113.5", password: "" })).toThrow()
    // The optional edition (BUI-59): its JSON and the keys of its names.
    const withEdition = DesktopProvisionInputSchema.parse({ address: "203.0.113.5", password: "pw", edition: "{}", keys: { VIBECHAT_CLOUDRU_KEY: "k" } })
    expect(withEdition.keys?.VIBECHAT_CLOUDRU_KEY).toBe("k")
    expect([...DESKTOP_EDITION_STEPS]).toEqual(["connect", "edition", "egress", "verify"])
    const ed = DesktopEditionApplySchema.parse({ state: "running", steps: DESKTOP_EDITION_STEPS.map((id) => ({ id, state: "pending" })), now: 1, log: [] })
    expect(ed.steps).toHaveLength(4)
    expect(DesktopEditionInfoSchema.parse({ edition: "e", profile: "private-server", contour: "ru", pi: true, keyNames: ["VIBECHAT_GIGACHAT_AUTH_KEY"] }).pi).toBe(true)
    expect(() => DesktopEditionInputSchema.parse({ edition: "" })).toThrow()
    // Domain and HTTPS (ADR 0028): optional names in the setup, and its own run on a server set up before.
    const withDomain = DesktopProvisionInputSchema.parse({ address: "203.0.113.5", password: "pw", domain: { previewSuffix: "preview.example.net", sitesTarget: "sites.example.net" } })
    expect(withDomain.domain?.sitesTarget).toBe("sites.example.net")
    expect([...DESKTOP_DOMAIN_STEPS]).toEqual(["connect", "domain", "verify"])
    const dom = DesktopDomainApplySchema.parse({
      state: "failed",
      steps: DESKTOP_DOMAIN_STEPS.map((id) => ({ id, state: id === "domain" ? "failed" : "done", ...(id === "domain" ? { subs: [{ id: "dns", state: "failed" }] } : {}) })),
      problem: { code: "dns", message: "DNS is not ready yet" },
      records: ["sites.example.net A 203.0.113.5"],
      now: 1,
      log: [],
    })
    expect(dom.problem?.code).toBe("dns")
    expect(() => DesktopDomainInputSchema.parse({ previewSuffix: "preview.example.net", sitesTarget: "" })).toThrow()
  })

  test("admin key and diagnostics (ADR 0006 in vibechat-desktop)", () => {
    expect(DesktopAdminKeySchema.parse({ state: "none" }).publicKey).toBeUndefined()
    const added = DesktopAdminKeySchema.parse({
      state: "added",
      address: "203.0.113.5",
      publicKey: "ssh-ed25519 AAAA vibechat-admin",
      fingerprint: "SHA256:abc",
      source: "added",
      consoleCommand: "incus exec vibechat-owner -- cat /var/lib/vibechat/admin-key.pub",
    })
    expect(added.source).toBe("added")
    expect(() => DesktopAdminKeySchema.parse({ state: "lost" })).toThrow()
    expect(DesktopAdminKeyExportSchema.parse({ saved: false }).file).toBeUndefined()
    expect(HostDiagnosticsSchema.parse({ kind: "doctor", text: "ok version", ok: true, at: "2026-12-04T12:00:00Z" }).ok).toBe(true)
    expect(() => HostDiagnosticsSchema.parse({ kind: "shell", text: "", at: "x" })).toThrow()
    expect(() => HostAdminKeyInputSchema.parse({ publicKey: "" })).toThrow()
    expect(() => HostAdminKeyHandoffSchema.parse({ path: "/var/lib/vibechat/admin-key.pub", sha256: "abc" })).toThrow()
    const diag = HOST_SEAM_ROUTES.filter((r) => r.path.startsWith("/host/diagnostics/")).map((r) => `${r.method} ${r.path}`)
    expect(diag).toEqual(["GET /host/diagnostics/logs", "GET /host/diagnostics/doctor", "GET /host/diagnostics/report"])
  })

  test("update now (ADR 0007 in vibechat-desktop)", () => {
    const st = HostUpdateStatusSchema.parse({ state: "up_to_date", current: "0.2.18", latest: "v0.2.18", at: "2026-12-04T12:00:00Z" })
    expect(st.installed).toBeUndefined()
    expect(() => HostUpdateStatusSchema.parse({ state: "queued", at: "x" })).toThrow()
    const d = DesktopUpdateSchema.parse({ supported: false, command: "sudo vibechat-server update" })
    expect(d.state).toBeUndefined()
    expect(DesktopUpdateSchema.parse({
      supported: true,
      command: "sudo vibechat-server update",
      state: "installed",
      installed: "v0.2.19",
      at: "2026-12-04T12:00:00Z",
      serverVersion: "0.2.19",
    }).serverVersion).toBe("0.2.19")
    const remote = HOST_REMOTE_ROUTES.filter((r) => r.path.startsWith("/host/update")).map((r) => `${r.method} ${r.path}`)
    expect(remote).toEqual(["POST /host/update", "GET /host/update/status"])
  })
})

describe("follow-up queue routes (vibechat-desktop ADR 0010)", () => {
  test("the five queue routes are in the seam, additive", () => {
    const keys = HOST_SEAM_ROUTES.map((r) => `${r.method} ${r.path}`)
    for (const k of [
      "GET /projects/:id/agent/sessions/:sid/queue",
      "POST /projects/:id/agent/sessions/:sid/queue",
      "PUT /projects/:id/agent/sessions/:sid/queue/:qid",
      "DELETE /projects/:id/agent/sessions/:sid/queue/:qid",
      "POST /projects/:id/agent/sessions/:sid/queue/:qid/send",
    ]) {
      expect(keys).toContain(k)
    }
  })
})
