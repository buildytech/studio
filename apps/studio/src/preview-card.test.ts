import { describe, expect, test } from "bun:test"
import { buildStepLabel, buildStripModel, buildTime, externalCardState } from "./preview-card"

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

describe("buildStripModel", () => {
  test("a host without the build state machine shows nothing", () => {
    expect(buildStripModel(null)).toBeNull()
    expect(buildStripModel({ state: "ready" })).toBeNull()
  })

  test("a ready build: number, short revision, time; nothing pending when it is up to date", () => {
    const m = buildStripModel({ state: "ready", phase: "ready", buildId: 4, sourceRevision: "0123456789ab", upToDate: true, buildFinishedAt: "2026-12-06T12:00:05Z" })!
    expect(m).toMatchObject({ phase: "ready", id: 4, revision: "0123456", pending: false, error: "", keptId: 0, finishedAt: "2026-12-06T12:00:05Z" })
  })

  test("a change that is not built yet is pending, unless a build runs", () => {
    expect(buildStripModel({ state: "ready", phase: "ready", buildId: 1, upToDate: false })!.pending).toBe(true)
    expect(buildStripModel({ state: "building", phase: "building", buildId: 2, upToDate: false })!.pending).toBe(false)
  })

  test("a failed build: the first lines of the error only, and the build the site still runs", () => {
    const error = ["error: one", "plugin: x", "", "  2 | a", "  3 | b", "  4 | c", "  5 | d", "  6 | e"].join("\n")
    const m = buildStripModel({ state: "failed", phase: "failed", buildId: 5, error, lastGood: { buildId: 4 } })!
    expect(m.phase).toBe("failed")
    expect(m.keptId).toBe(4)
    expect(m.error.split("\n")).toEqual(["error: one", "plugin: x", "  2 | a", "  3 | b", "  4 | c", "  5 | d"])
    // a ready build never carries an error or a kept build
    expect(buildStripModel({ state: "ready", phase: "ready", buildId: 6, error: "stale", lastGood: { buildId: 4 } })).toMatchObject({ error: "", keptId: 0 })
  })

  test("an unknown phase reads as idle; a running build has no finish time", () => {
    expect(buildStripModel({ state: "x", phase: "weird" })!.phase).toBe("idle")
    expect(buildStripModel({ state: "building", phase: "building", buildFinishedAt: "2026-12-06T12:00:05Z" })!.finishedAt).toBe("")
  })
})

describe("buildTime", () => {
  test("formats a stamp and survives garbage", () => {
    expect(buildTime("2026-12-06T12:00:05Z", "en-GB")).toMatch(/^\d\d:\d\d:\d\d$/)
    expect(buildTime("not a date")).toBe("")
  })
})
