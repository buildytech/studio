import { describe, expect, test } from "bun:test"
import { render } from "solid-js/web"
import { PreviewBuildStrip, type PreviewBuildStripProps } from "./PreviewBuildStrip"

function mount(props: PreviewBuildStripProps) {
  const host = document.createElement("div")
  document.body.append(host)
  render(() => <PreviewBuildStrip {...props} />, host)
  return host
}

describe("PreviewBuildStrip", () => {
  test("a ready build: the phase line with number and revision", () => {
    const host = mount({ build: { state: "ready", phase: "ready", buildId: 4, sourceRevision: "0123456789ab", upToDate: true, buildFinishedAt: "2026-12-06T12:00:05Z" } })
    const strip = host.querySelector("[data-build-phase]")!
    expect(strip.getAttribute("data-build-phase")).toBe("ready")
    expect(strip.textContent).toContain("Build #4 is ready.")
    expect(strip.textContent).toContain("revision 0123456")
    expect(strip.textContent).toContain("finished")
    expect(host.querySelector(".preview-build-error")).toBeNull()
    expect(host.querySelector("[style]")).toBeNull()
  })

  test("a failed build: the error brief and the build the site still runs", () => {
    const host = mount({ build: { state: "failed", phase: "failed", buildId: 5, error: "error: Expected whitespace\nplugin: vite-plugin-svelte:compile", lastGood: { buildId: 4 } } })
    expect(host.querySelector("[data-build-phase]")?.getAttribute("data-build-phase")).toBe("failed")
    expect(host.textContent).toContain("Build #5 failed.")
    expect(host.querySelector(".preview-build-error")?.textContent).toContain("Expected whitespace")
    expect(host.textContent).toContain("The site still runs build #4.")
  })

  test("pending change is said, and quiet hides a plain ready build", () => {
    const pending = mount({ build: { state: "ready", phase: "ready", buildId: 1, upToDate: false } })
    expect(pending.textContent).toContain("Newer changes are not built yet.")
    const quiet = mount({ quiet: true, build: { state: "ready", phase: "ready", buildId: 1, upToDate: true } })
    expect(quiet.querySelector("[data-build-phase]")).toBeNull()
    const quietFailed = mount({ quiet: true, build: { state: "failed", phase: "failed", buildId: 2, error: "error: x" } })
    expect(quietFailed.querySelector("[data-build-phase]")?.getAttribute("data-build-phase")).toBe("failed")
  })

  test("a host without build state renders nothing", () => {
    expect(mount({ build: { state: "ready" } }).querySelector("[data-build-phase]")).toBeNull()
    expect(mount({}).querySelector("[data-build-phase]")).toBeNull()
  })
})
