import { describe, expect, test } from "bun:test"

const calls: { path: string; method: string; body?: string }[] = []
let totpEnabled = false
let sessions = 2

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const path = String(input)
  const method = init?.method ?? "GET"
  calls.push({ path, method, body: init?.body as string | undefined })
  const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } })
  switch (`${method} ${path}`) {
    case "GET /auth/status":
      return json({ method: "session", browserLogin: true, sessions, totp: { available: true, enabled: totpEnabled, recoveryLeft: totpEnabled ? 10 : undefined } })
    case "POST /auth/totp/setup":
      return json({ secret: "JBSWY3DPEHPK3PXP", otpauthUri: "otpauth://totp/x", qrSvg: "<svg xmlns='http://www.w3.org/2000/svg'/>", expiresInSeconds: 600 })
    case "POST /auth/totp/enable":
      totpEnabled = true
      return json({ enabled: true, recoveryCodes: ["aaaa-bbbb-cccc-dddd", "eeee-ffff-gggg-hhhh"] })
    case "POST /auth/sessions/revoke-all":
      sessions = 0
      return json({ ok: true, revoked: 2, next: "/auth/login" })
  }
  return json({ error: "not found" }, 404)
}) as typeof fetch

const tick = () => new Promise((r) => setTimeout(r, 0))
const settle = async () => {
  for (let i = 0; i < 6; i++) await tick()
}

describe("Settings > Security", () => {
  test("two-factor setup shows the QR code as an image, then the recovery codes once", async () => {
    const { render } = await import("solid-js/web")
    const Security = (await import("./sections/Security")).default
    const host = document.createElement("div")
    document.body.append(host)
    render(() => <Security />, host)
    await settle()
    expect(host.querySelector('[data-auth="logout"]')).toBeTruthy()
    expect(host.querySelector('[data-auth="revoke-all"]')).toBeTruthy()
    host.querySelector<HTMLButtonElement>('[data-auth="totp-setup"]')!.click()
    await settle()
    const img = host.querySelector<HTMLImageElement>("img.settings-qr")!
    expect(img.getAttribute("src")!.startsWith("data:image/svg+xml;base64,")).toBe(true)
    expect(host.querySelector("svg")).toBeNull() // the server's SVG is never inserted as markup
    expect(host.querySelector('[data-auth="totp-secret"]')?.textContent).toBe("JBSWY3DPEHPK3PXP")
    const input = host.querySelector<HTMLInputElement>("input")!
    input.value = "123456"
    input.dispatchEvent(new Event("input", { bubbles: true }))
    await tick()
    host.querySelector<HTMLButtonElement>('[data-auth="totp-enable"]')!.click()
    await settle()
    expect(calls.find((c) => c.path === "/auth/totp/enable")?.body).toBe(JSON.stringify({ code: "123456" }))
    expect(host.querySelectorAll('[data-auth="recovery-codes"] li')).toHaveLength(2)
    expect(host.querySelector('[data-auth="totp-secret"]')).toBeNull()
    host.remove()
  })
})
