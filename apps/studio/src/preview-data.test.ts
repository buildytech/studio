import { describe, expect, test } from "bun:test"
import { backupTime, dataOutcome, hasPreviewData, latestBackup, seedKey } from "./preview-data"
import type { PreviewDataResult } from "./host/types"

const result = (over: Partial<PreviewDataResult>): PreviewDataResult => ({ ok: true, action: "reset", backup: null, removed: 0, restarted: true, ...over })

describe("preview data model", () => {
  test("the action shows only for a preview with a database", () => {
    expect(hasPreviewData({ data: { supported: true, kind: "sqlite" } })).toBe(true)
    expect(hasPreviewData({ data: { supported: false } })).toBe(false)
    expect(hasPreviewData({})).toBe(false)
    expect(hasPreviewData(null)).toBe(false)
  })

  test("seed sentences exist for both starters and an unknown kind has none", () => {
    expect(seedKey("pocketbase")).toBe("data.seed.pocketbase")
    expect(seedKey("sqlite")).toBe("data.seed.sqlite")
    expect(seedKey("postgres")).toBe("")
    expect(seedKey(undefined)).toBe("")
  })

  test("the newest backup is the first of the list", () => {
    expect(latestBackup(null)).toBeNull()
    expect(latestBackup({ supported: true, backups: [] })).toBeNull()
    const b = (id: string) => ({ id, createdAt: "2026-12-06T10:00:00Z", reason: "reset", files: 1, bytes: 1 })
    expect(latestBackup({ supported: true, backups: [b("b2"), b("b1")] })?.id).toBe("b2")
  })

  test("a time that does not parse is empty", () => {
    expect(backupTime("nope")).toBe("")
    expect(backupTime("2026-12-06T10:00:00Z", "en").length).toBeGreaterThan(5)
  })

  test("the outcome names the backup, a missing one and a failed restart", () => {
    expect(dataOutcome(result({ backup: { id: "b1", createdAt: "", reason: "reset", files: 2, bytes: 3 } }))).toEqual({ message: "data.doneReset", backupId: "b1", noBackup: false })
    expect(dataOutcome(result({ action: "restore" })).message).toBe("data.doneRestore")
    expect(dataOutcome(result({})).noBackup).toBe(true)
    const failed = dataOutcome(result({ restarted: false, restartError: "no port" }))
    expect(failed.message).toBe("data.restartFailed")
    expect(failed.restartError).toBe("no port")
  })
})
