import { describe, expect, test } from "bun:test"
import { HOST_DESKTOP_ROUTES, HOST_SEAM_PREFIX, HOST_SEAM_ROUTES, type HostSeamRoute } from "@buildy/agent-contract"
import { HttpHostClient, type HostClient } from "./host-client"

type Call = { method: string; url: string; body?: unknown }

/** A transport that records every request and answers what each route needs. */
function recordingFetch(calls: Call[]): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    calls.push({ method: (init?.method ?? "GET").toUpperCase(), url, body: init?.body })
    if (url.endsWith("/events")) {
      return new Response(new ReadableStream({ start: (c) => c.close() }), { status: 200 })
    }
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    })
  }) as typeof fetch
}

function routeRegex(r: HostSeamRoute): RegExp {
  const p = r.path.replace(/:[a-zA-Z]+/g, "[^/?]+")
  return new RegExp(`^${HOST_SEAM_PREFIX}${p}(\\?.*)?$`)
}

function matchRoute(c: Call): HostSeamRoute | undefined {
  const path = c.url.replace(/^https?:\/\/[^/]+/, "")
  return [...HOST_SEAM_ROUTES, ...HOST_DESKTOP_ROUTES].find((r) => r.method === c.method && routeRegex(r).test(path))
}

/** Calls every HostClient method once with sample arguments. */
async function exercise(h: HostClient): Promise<void> {
  const file = new File([new Uint8Array([1])], "shot.png", { type: "image/png" })
  await h.hostCapabilities()
  await h.desktopConnection()
  await h.desktopConnect({ address: "srv.example", user: "vibechat-tunnel", token: "t" })
  await h.desktopDisconnect(true)
  await h.desktopCapabilities()
  await h.desktopServers()
  await h.desktopServerMode(false)
  await h.desktopForgetServer("a1b2c3d4e5f60718")
  await h.desktopProvision()
  await h.desktopProvisionStart({ address: "203.0.113.5", password: "pw" })
  await h.desktopEditionParse("{}")
  await h.desktopEdition()
  await h.desktopEditionStart({ edition: "{}", keys: {} })
  await h.desktopDomain()
  await h.desktopDomainStart({ previewSuffix: "preview.example.net", sitesTarget: "sites.example.net" })
  await h.desktopEgress()
  await h.desktopEgressAllow({ hosts: ["gitverse.ru"], reason: "git:gitverse" })
  await h.desktopSaveArchive({ projectId: "p1" })
  await h.desktopAdminKey()
  await h.desktopAdminKeyCreate()
  await h.desktopAdminKeyCheck()
  await h.desktopAdminKeyExport()
  await h.desktopSaveReport()
  await h.desktopUpdateStatus()
  await h.desktopUpdateNow()
  await h.hostDiagnosticsLogs()
  await h.hostDiagnosticsDoctor()
  await h.cursorAccount()
  await h.listMyCredentials()
  await h.putMyCredential("cursor-sdk", "cursor", "k")
  await h.deleteMyCredential("cursor-sdk", "cursor")
  await h.agentSettings()
  await h.putAgentSettings({ default: "pi" })
  await h.piProviders()
  await h.testPiProvider({ preset: "cloudru", key: "k" })
  await h.savePiProvider("cloudru", { preset: "cloudru", models: [{ upstream: "m" }] })
  await h.removePiProvider("cloudru")
  await h.setPiDefault("cloudru", "m")
  await h.applyPiProviders()
  await h.listTemplates()
  await h.listProjects()
  await h.createProject("A", "vite-svelte-bun")
  await h.cloneProject("p1", "B")
  await h.deleteProject("p1", "A")
  await h.ensure("p1")
  await h.stop("p1")
  await h.status("p1")
  await h.previewGrant("p1")
  await h.previewData("p1")
  await h.resetPreviewData("p1")
  await h.network("p1")
  await h.putNetwork("p1", { mode: "closed", hosts: [], packages: [], fonts: ["*"], tools: { ui8kit: true, bunAdd: true, fonts: true } })
  await h.managed("p1")
  await h.switchManaged("p1", "ru")
  await h.rollbackManaged("p1")
  await h.managedTokens("p1")
  await h.createManagedToken("p1", { name: "agent", scopes: ["entries:read"], days: 90 })
  await h.revokeManagedToken("p1", "01JTOKEN")
  await h.contentEntries("p1", { kind: "post", q: "" })
  await h.createContentEntry("p1", { kind: "post", title: "x" })
  await h.contentEntry("p1", "01E")
  await h.saveContentEntry("p1", "01E", { title: "y" }, "agent")
  await h.deleteContentEntry("p1", "01E")
  await h.contentRevisions("p1", "01E")
  await h.contentMedia("p1")
  await h.contentTerms("p1", "category")
  await h.contentGraph("p1")
  await h.contentManifest("p1")
  await h.managedBackups("p1")
  await h.createManagedBackup("p1")
  await h.importManagedBackup("p1", new Blob(["x"]))
  await h.restoreManagedBackup("p1", "pg-20261207-010000-manual")
  await h.resetManagedData("p1")
  await h.uploadContentMedia("p1", { filename: "a.png", data: "AAAA" })
  await h.putContentDraft("p1", "s1", "01E", { title: "", excerpt: "", cover: "", content: "", media: [] })
  await h.contentDraft("p1", "s1", "01E")
  await h.restorePreviewData("p1")
  await h.restorePreviewData("p1", "20261206-010000-000")
  await h.listProjectFiles("p1")
  await h.readProjectFile("p1", "src/App.svelte")
  await h.writeProjectFile("p1", "src/App.svelte", "x")
  await h.createProjectEntry("p1", "src/new.ts", "file")
  await h.renameProjectEntry("p1", "src/a.ts", "src/b.ts")
  await h.copyProjectEntry("p1", "src/a.ts", "src/a copy.ts")
  await h.deleteProjectEntry("p1", "src/old", true)
  await h.exportProjectBrief("p1")
  await h.importProjectBrief("p1", {})
  await h.projectArchiveCheck("p1")
  await h.importProjectZip("p1", file)
  await h.briefFromImage("p1", file)
  await h.agentCapabilities("p1")
  await h.agentSessions("p1")
  await h.createAgentSession("p1")
  await h.deleteAgentSession("p1", "s1")
  await h.promptAgent("p1", "s1", "hi", "auto")
  await h.agentTranscript("p1", "s1", 3)
  await h.openAgentEvents("p1", "s1")
  await h.exportAgentSession("p1", "s1")
  await h.abortAgent("p1", "s1")
  await h.agentQueue("p1", "s1")
  await h.queueFollowUp("p1", "s1", { text: "also the footer", modelId: "auto" })
  await h.editFollowUp("p1", "s1", "q1", "also the header")
  await h.removeFollowUp("p1", "s1", "q1")
  await h.sendFollowUpNow("p1", "s1", "q1")
  await h.importAgentSession("p1", {})
  await h.runFeedback("p1", "r1", { rating: "up" })
  await h.domains("p1")
  await h.setDomain("p1", "blog.example.org")
  await h.verifyDomain("p1")
  await h.removeDomain("p1")
  await h.publish("p1")
  await h.unpublish("p1")
  await h.gitAccounts()
  await h.addGitAccount("github", "t")
  await h.checkGitAccount("a1")
  await h.deleteGitAccount("a1")
  await h.gitRepos("a1")
  await h.createGitRepo("a1", "r")
  await h.projectGit("p1")
  await h.bindGit("p1", { account: "a1", repo: "o/r", branch: "main" })
  await h.unbindGit("p1")
  await h.gitPush("p1", "m")
  await h.gitPull("p1")
  await h.gitDeploy("p1")
  await h.adminPanel("p1")
  await h.setAdminPanel("p1", false)
  await h.siteVariables("p1")
  await h.saveSiteVariables("p1", { A: { value: "x" } })
  await h.applySiteVariables("p1")
}

describe("HostClient ↔ host seam contract (docs/adr/0002)", () => {
  test("every call maps to a seam route and every seam route has a call", async () => {
    const calls: Call[] = []
    const h = new HttpHostClient({ baseUrl: HOST_SEAM_PREFIX, fetch: recordingFetch(calls) })
    await exercise(h)
    // Downloads the browser fetches by URL (no JSON call): the report bundle.
    calls.push({ method: "GET", url: h.hostDiagnosticsReportUrl() })
    calls.push({ method: "GET", url: h.managedBackupUrl("p1", "pg-20261207-010000-manual") })
    // Images the editor shows by URL.
    calls.push({ method: "GET", url: h.contentMediaBase("p1") + "01abcdefghij.png" })
    const unmatched = calls.filter((c) => !matchRoute(c)).map((c) => `${c.method} ${c.url}`)
    expect(unmatched).toEqual([])
    const covered = new Set(calls.map((c) => matchRoute(c)!).map((r) => `${r.method} ${r.path}`))
    const missing = [...HOST_SEAM_ROUTES, ...HOST_DESKTOP_ROUTES].map((r) => `${r.method} ${r.path}`).filter((k) => !covered.has(k))
    expect(missing).toEqual([])
  })

  test("the archive URL is the seam route, for a browser download", () => {
    const h = new HttpHostClient({ baseUrl: HOST_SEAM_PREFIX, fetch: recordingFetch([]) })
    expect(matchRoute({ method: "GET", url: h.projectArchiveUrl("p1") })?.path).toBe("/projects/:id/archive.zip")
    expect(matchRoute({ method: "GET", url: h.hostDiagnosticsReportUrl() })?.path).toBe("/host/diagnostics/report")
  })

  test("a cloud base URL prefixes every request and the auth hook adds headers", async () => {
    const calls: Call[] = []
    const seen: string[] = []
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      seen.push(new Headers(init?.headers).get("Authorization") ?? "")
      return recordingFetch(calls)(input, init)
    }) as typeof fetch
    const h = new HttpHostClient({
      baseUrl: `https://cloud.example${HOST_SEAM_PREFIX}`,
      fetch: fetchImpl,
      headers: () => ({ Authorization: "Bearer t" }),
    })
    await h.listProjects()
    await h.promptAgent("p1", "s1", "hi", "auto")
    expect(calls.every((c) => c.url.startsWith(`https://cloud.example${HOST_SEAM_PREFIX}/`))).toBe(true)
    expect(seen).toEqual(["Bearer t", "Bearer t"])
  })

  test("errors carry the host's { error } message and status", async () => {
    const h = new HttpHostClient({
      baseUrl: HOST_SEAM_PREFIX,
      fetch: (async () =>
        new Response(JSON.stringify({ error: "nope" }), { status: 501 })) as unknown as typeof fetch,
    })
    await expect(h.listProjects()).rejects.toMatchObject({ status: 501, message: "nope" })
  })
})
