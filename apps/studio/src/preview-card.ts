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
