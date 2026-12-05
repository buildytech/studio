import { Show, type JSX } from "solid-js"
import { tprev } from "../../i18n/preview"
import { Box, Text } from "../../primitives"
import { buildStripModel, buildTime } from "../../preview-card"
import type { PreviewBuild } from "../../host/types"
import "./preview-build-strip.css"

export type PreviewBuildStripProps = {
  build?: PreviewBuild | null
  /** Show the strip only when something needs the person's eye (a failed build, a running one, a change not built yet). */
  quiet?: boolean
}

/**
 * Where the build is, briefly: the phase with its number, revision and time, a note while a newer change is not built, and
 * the first lines of the compiler error of a failed build. The host tracks it for every runner (vibechat-desktop ADR 0009).
 */
export function PreviewBuildStrip(props: PreviewBuildStripProps): JSX.Element {
  const model = () => buildStripModel(props.build)
  const visible = () => {
    const m = model()
    if (!m) return false
    return !props.quiet || m.phase === "failed" || m.phase === "building" || m.pending
  }
  const line = () => {
    const m = model()
    if (!m) return ""
    const head =
      m.phase === "idle"
        ? tprev("build.idle")
        : m.phase === "building"
          ? tprev("build.building", { id: m.id })
          : m.phase === "failed"
            ? tprev("build.failed", { id: m.id })
            : tprev("build.ready", { id: m.id })
    const parts = [head]
    if (m.revision) parts.push(tprev("build.revision", { rev: m.revision }))
    const time = m.finishedAt ? buildTime(m.finishedAt) : ""
    if (time) parts.push(tprev("build.at", { time }))
    return parts.join(" · ")
  }
  return (
    <Show when={visible()}>
      <Box class="preview-build-strip" role="status" aria-live="polite" data-build-phase={model()!.phase}>
        <Text tag="span" class="preview-build-line">{line()}</Text>
        <Show when={model()!.keptId > 0}>
          <Text tag="span" class="preview-build-note">{tprev("build.keptOld", { id: model()!.keptId })}</Text>
        </Show>
        <Show when={model()!.pending}>
          <Text tag="span" class="preview-build-note">{tprev("build.pending")}</Text>
        </Show>
        <Show when={model()!.error}>
          <Text tag="pre" class="preview-build-error">{model()!.error}</Text>
        </Show>
      </Box>
    </Show>
  )
}
