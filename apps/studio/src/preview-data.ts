import type { PreviewDataBackup, PreviewDataInfo, PreviewDataResult, PreviewStatusInfo } from "./host/types"
import type { PreviewKey } from "./i18n/preview"

/** Reset replaces the data with a fresh seed; restore puts the latest backup back. */
export type PreviewDataMode = "reset" | "restore"

/** The Studio offers the action only for a preview that has a database (a Vite project has none; an older host sends no `data`). */
export function hasPreviewData(info: Pick<PreviewStatusInfo, "data"> | null | undefined): boolean {
  return info?.data?.supported === true
}

/** The seed sentence for a kind of starter ("" for a kind this Studio does not know: the lead is enough). */
export function seedKey(kind: string | undefined): PreviewKey | "" {
  if (kind === "pocketbase") return "data.seed.pocketbase"
  if (kind === "sqlite") return "data.seed.sqlite"
  return ""
}

/** Date and time of an RFC 3339 stamp for the person's locale ("" when it does not parse). */
export function backupTime(iso: string, locale?: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString(locale, { dateStyle: "short", timeStyle: "medium" })
}

/** The backup a restore would put back: the newest. */
export function latestBackup(info: PreviewDataInfo | null | undefined): PreviewDataBackup | null {
  const list = info?.backups ?? []
  return list.length > 0 ? list[0]! : null
}

/** What the person is told after an action: the outcome, the backup that was made and a failed restart. */
export type PreviewDataOutcome = { message: PreviewKey; backupId?: string; noBackup: boolean; restartError?: string }

export function dataOutcome(result: PreviewDataResult): PreviewDataOutcome {
  if (!result.restarted) {
    return { message: "data.restartFailed", backupId: result.backup?.id, noBackup: !result.backup, restartError: result.restartError ?? "" }
  }
  return {
    message: result.action === "restore" ? "data.doneRestore" : "data.doneReset",
    backupId: result.backup?.id,
    noBackup: !result.backup,
  }
}
