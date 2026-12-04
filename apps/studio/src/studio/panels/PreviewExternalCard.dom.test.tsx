import { describe, expect, test } from "bun:test"
import { render } from "solid-js/web"
import { PreviewExternalCard, type PreviewExternalCardProps } from "./PreviewExternalCard"

function mount(props: Partial<PreviewExternalCardProps>) {
  const calls = { open: 0, start: 0 }
  const host = document.createElement("div")
  document.body.append(host)
  render(
    () => (
      <PreviewExternalCard
        state="ready"
        windowOpen={false}
        busy={false}
        onOpen={() => (calls.open += 1)}
        onStart={() => (calls.start += 1)}
        {...props}
      />
    ),
    host,
  )
  return { host, calls }
}

describe("PreviewExternalCard", () => {
  test("says why the preview is not in the frame and opens it in a window of its own", () => {
    const { host, calls } = mount({})
    const card = host.querySelector("[data-preview-card]")
    expect(card?.getAttribute("data-preview-card")).toBe("ready")
    expect(host.querySelector(".preview-card-title")?.textContent).toBe("The preview opens in its own window")
    expect(host.querySelector(".preview-card-lead")?.textContent).toContain("security headers forbid showing it in a frame")
    expect(host.querySelector(".preview-card-lead")?.textContent).toContain("sign-in and the admin panel")
    expect(host.querySelector("[style]")).toBeNull()
    const open = host.querySelector<HTMLButtonElement>("[data-preview-open]")!
    expect(open.textContent).toContain("Open in new window")
    expect(open.disabled).toBe(false)
    open.click()
    expect(calls.open).toBe(1)
    expect(host.querySelector("[role=status]")?.textContent).toContain("The site is running and ready.")
  })

  test("an open window is brought to the front, not opened again", () => {
    const { host } = mount({ windowOpen: true })
    expect(host.querySelector("[data-preview-open]")?.textContent).toContain("Show the preview window")
  })

  test("while it builds: the crate count and the step, and the window button waits", () => {
    const { host } = mount({ state: "building", build: { state: "building", compiled: 41, step: "Compiling serde v1.0.200" } })
    const text = host.querySelector("[role=status]")?.textContent ?? ""
    expect(text).toContain("41 crates compiled so far")
    expect(text).toContain("Now: serde v1.0.200")
    expect(host.querySelector<HTMLButtonElement>("[data-preview-open]")?.disabled).toBe(true)
  })

  test("a failed build shows the end of the log and a restart", () => {
    const { host, calls } = mount({ state: "failed", build: { state: "failed", log: "error[E0425]: cannot find value `x`" } })
    expect(host.querySelector(".preview-card-log")?.textContent).toContain("E0425")
    const buttons = [...host.querySelectorAll("button")]
    const restart = buttons.find((b) => b.textContent?.includes("Restart preview"))!
    restart.click()
    expect(calls.start).toBe(1)
  })

  test("stopped: a start button, no window button", () => {
    const { host, calls } = mount({ state: "stopped" })
    expect(host.querySelector("[data-preview-open]")).toBeNull()
    host.querySelector<HTMLButtonElement>("button")!.click()
    expect(calls.start).toBe(1)
  })

  test("a blocked pop-up is explained", () => {
    const { host } = mount({ notice: "The browser blocked the new window." })
    expect(host.querySelector("[role=alert]")?.textContent).toContain("blocked")
  })
})
