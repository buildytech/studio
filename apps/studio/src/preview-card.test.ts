import { describe, expect, test } from "bun:test"
import { buildStepLabel, externalCardState } from "./preview-card"

describe("externalCardState", () => {
  test("stopped, however the host spells it", () => {
    for (const status of ["stopped", "idle", "not_found", ""]) {
      expect(externalCardState({ status })).toBe("stopped")
    }
  })

  test("a cold build is building although the status page already answers", () => {
    expect(externalCardState({ status: "starting", ready: false, build: { state: "building", compiled: 3 } })).toBe("building")
    expect(externalCardState({ status: "running", ready: true, build: { state: "building" } })).toBe("building")
  })

  test("ready needs the site, not only the port", () => {
    expect(externalCardState({ status: "running", ready: true, build: { state: "ready" } })).toBe("ready")
    expect(externalCardState({ status: "starting", ready: false, build: { state: "ready" } })).toBe("building")
  })

  test("a failed build or an exited site is failed", () => {
    expect(externalCardState({ status: "running", ready: false, build: { state: "failed", log: "error" } })).toBe("failed")
    expect(externalCardState({ status: "exited", error: "dev server exited" })).toBe("failed")
  })

  test("an older host without build still answers", () => {
    expect(externalCardState({ status: "running", ready: true })).toBe("ready")
    expect(externalCardState({ status: "starting", ready: false })).toBe("building")
  })
})

describe("buildStepLabel", () => {
  test("names the crate", () => {
    expect(buildStepLabel("Compiling serde v1.0.200")).toBe("serde v1.0.200")
    expect(buildStepLabel("   Compiling site v0.1.0 (/var/lib/vibechat/projects/x)")).toBe("site v0.1.0")
    expect(buildStepLabel("Starting the site")).toBe("Starting the site")
    expect(buildStepLabel(undefined)).toBe("")
  })
})
