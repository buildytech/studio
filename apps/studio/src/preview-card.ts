/**
 * The preview card of an app that keeps its own frame and cookie policy (PublicOrigin: a Cargo app). Its preview
 * opens in a window of its own; the card says where the build is and offers that window.
 */
import type { PreviewBuild } from "./host/types"

export type ExternalCardState = "stopped" | "building" | "ready" | "failed"

export type ExternalCardInput = {
  status: string
  ready?: boolean
  build?: PreviewBuild | null
  error?: string
}

/** Stopped, building, ready or failed, from the host's status (a host without `build` still gets a sensible answer). */
export function externalCardState(i: ExternalCardInput): ExternalCardState {
  if (i.build?.state === "failed") return "failed"
  if (i.status === "exited" || i.status === "error" || (i.error && i.status !== "starting")) return "failed"
  if (i.status === "stopped" || i.status === "idle" || i.status === "not_found" || i.status === "") return "stopped"
  if (i.build) return i.build.state === "ready" && i.status === "running" ? "ready" : "building"
  return i.status === "running" && i.ready ? "ready" : "building"
}

/** The crate the build is on: `Compiling serde v1.0.200` becomes `serde v1.0.200`. */
export function buildStepLabel(step: string | undefined): string {
  const s = (step ?? "").trim()
  const m = /^Compiling\s+(.+?)(?:\s+\(.*\))?$/.exec(s)
  return m ? m[1]! : s
}

/** What the build strip says: the phase, its line, whether a newer change waits, the error's first lines. */
export type BuildStripModel = {
  phase: "idle" | "building" | "ready" | "failed"
  id: number
  revision: string
  /** RFC 3339 of the last finish, or "". */
  finishedAt: string
  /** A change on disk is not in the last build yet. */
  pending: boolean
  /** The first lines of the compiler error (a failed build), at most `ERROR_BRIEF_LINES`. */
  error: string
  /** The build the site still runs after a failed rebuild (0: none). */
  keptId: number
}

const ERROR_BRIEF_LINES = 6

/** The strip's content from the host's `build` (null when the host reports no tracked build: an older host, or a stopped preview). */
export function buildStripModel(build: PreviewBuild | null | undefined): BuildStripModel | null {
  if (!build?.phase) return null
  const phase = build.phase === "building" || build.phase === "ready" || build.phase === "failed" ? build.phase : "idle"
  const lines = (build.error ?? "").split("\n").map((l) => l.trimEnd()).filter((l) => l.trim() !== "")
  return {
    phase,
    id: build.buildId ?? 0,
    revision: (build.sourceRevision ?? "").slice(0, 7),
    finishedAt: phase === "building" ? "" : (build.buildFinishedAt ?? ""),
    pending: build.upToDate === false && phase !== "building",
    error: phase === "failed" ? lines.slice(0, ERROR_BRIEF_LINES).join("\n") : "",
    keptId: phase === "failed" ? (build.lastGood?.buildId ?? 0) : 0,
  }
}

/** The time of an RFC 3339 stamp for the person's locale ("" when it does not parse). */
export function buildTime(iso: string, locale?: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", second: "2-digit" })
}
