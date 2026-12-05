import { Show, type JSX } from "solid-js"
import { AppIcon } from "../../app-icons"
import { Title } from "../../compose"
import { tprev } from "../../i18n/preview"
import type { PreviewBuild } from "../../host/types"
import { Box, Button, Text } from "../../primitives"
import { buildStepLabel, type ExternalCardState } from "../../preview-card"
import "../../editor/wait-progress.css"
import { PreviewBuildStrip } from "./PreviewBuildStrip"
import "./preview-card.css"

export type PreviewExternalCardProps = {
  state: ExternalCardState
  build?: PreviewBuild | null
  error?: string
  /** The preview window is open: the main button brings it to the front. */
  windowOpen: boolean
  /** The host is working on a Start (the button waits). */
  busy: boolean
  /** Shown under the button: the browser blocked the window, or the grant failed. */
  notice?: string
  onOpen: () => void
  onStart: () => void
}

/**
 * The Preview panel of an app that keeps its own frame and cookie policy (PublicOrigin, a Cargo app): the card says why
 * the preview is not in the frame, where the build is, and opens the preview in a window of its own.
 */
export function PreviewExternalCard(props: PreviewExternalCardProps): JSX.Element {
  const stateLine = () => {
    const b = props.build
    switch (props.state) {
      case "ready":
        return tprev("card.ready")
      case "failed":
        return tprev("card.failed")
      case "building":
        return (b?.compiled ?? 0) > 0 ? tprev("card.buildingCount", { count: b?.compiled ?? 0 }) : tprev("card.building")
      default:
        return tprev("card.stopped")
    }
  }
  const step = () => {
    const label = buildStepLabel(props.build?.step)
    if (props.state !== "building" || !label) return ""
    return label === "Starting the site" ? tprev("card.starting") : tprev("card.now", { step: label })
  }
  const log = () => (props.state === "failed" ? (props.build?.log || props.error || "").trim() : "")
  const running = () => props.state === "ready" || props.state === "building"
  return (
    <Box class="preview-card" role="region" aria-label={tprev("card.title")} data-preview-card={props.state}>
      <Box class="preview-card-head">
        <AppIcon name="external-link" size={22} class="preview-card-icon" />
        <Title as={2} class="preview-card-title">{tprev("card.title")}</Title>
      </Box>
      <Text tag="p" class="preview-card-lead">{tprev("card.lead")}</Text>
      <Box class="preview-card-state" role="status" aria-live="polite" data-state={props.state}>
        <Box class="preview-card-statusline">
          <Show when={props.state === "building"}>
            <AppIcon name="loader" size={16} class="preview-card-spin" />
          </Show>
          <Text tag="span">{stateLine()}</Text>
        </Box>
        <Show when={step()}>
          <Text tag="span" class="preview-card-step">{step()}</Text>
        </Show>
      </Box>
      <PreviewBuildStrip build={props.build} />
      <Show when={log()}>
        <Text tag="p" class="preview-card-note">{tprev("card.logTitle")}</Text>
        <Text tag="pre" class="preview-card-log">{log()}</Text>
      </Show>
      <Box class="preview-card-actions">
        <Show
          when={running() || props.state === "failed"}
          fallback={
            <Button type="button" class="btn primary" disabled={props.busy} onClick={props.onStart}>
              <AppIcon name="play" size={14} filled />
              {tprev("card.start")}
            </Button>
          }
        >
          <Button type="button" class="btn primary" disabled={props.state !== "ready"} onClick={props.onOpen} data-preview-open>
            <AppIcon name="external-link" size={14} />
            {props.windowOpen ? tprev("card.show") : tprev("card.open")}
          </Button>
          <Show when={props.state === "failed"}>
            <Button type="button" class="btn ghost" disabled={props.busy} onClick={props.onStart}>
              {tprev("card.restart")}
            </Button>
          </Show>
        </Show>
      </Box>
      <Show when={props.notice}>
        <Text tag="p" class="preview-card-note" role="alert">{props.notice}</Text>
      </Show>
      <Show when={props.state === "ready"}>
        <Text tag="p" class="preview-card-note">{tprev("card.edits")}</Text>
      </Show>
    </Box>
  )
}
