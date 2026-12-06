import { createSignal, type JSX } from "solid-js"
import { HarnessView } from "../../harness/HarnessView"
import type { StudioPanelProps } from "./types"
import { Box, Button, Text } from "../../primitives"
import { AppIcon } from "../../app-icons"
import { tharn } from "../../i18n/harness"

export default function HarnessPanel(props: StudioPanelProps): JSX.Element {
  const [refreshTick, setRefreshTick] = createSignal(0)

  return (
    <Box class="studio-panel-surface">
      <Box class="panel-provider-toolbar">
        <Text tag="span" class="panel-provider-title">{tharn("title")}</Text>
        <Box class="side-toolbar-actions">
          <Button
            type="button"
            class="side-icon-btn"
            title={tharn("refresh")}
            aria-label={tharn("refresh")}
            onClick={() => setRefreshTick((value) => value + 1)}
          >
            <AppIcon name="refresh" size={15} />
          </Button>
        </Box>
      </Box>
      <Box class="studio-panel-content">
        <HarnessView projectId={props.projectId} refreshTick={refreshTick()} />
      </Box>
    </Box>
  )
}
