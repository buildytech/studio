import { Show, lazy, type JSX } from "solid-js"
import { tset } from "../../i18n/settings"
import { Box, Text } from "../../primitives"
import { ServerSettings } from "../../ServerSettings"
import type { SettingsSectionProps } from "../registry"

const ServerHelp = lazy(() => import("../../ServerHelp"))
const ServerTools = lazy(() => import("../../ServerTools"))

/**
 * Server (desktop + server): the desktop app's SSH connection to the server (the same card as the start screen), the
 * admin key and the diagnostics (ServerTools), and the server help (SSH keys, backups). In a plain browser there is no
 * desktop app: where the Studio comes from, and the diagnostics.
 */
export default function Server(props: SettingsSectionProps): JSX.Element {
  return (
    <Box class="settings-cards">
      <Show
        when={props.ctx.conn}
        fallback={
          <Box tag="section" class="settings-card">
            <Text class="settings-card-sub">{tset("server.browser")}</Text>
            <Text tag="code" class="settings-masked">{location.origin}</Text>
            <ServerTools conn={null} />
          </Box>
        }
      >
        {(c) => (
          <>
            <ServerSettings conn={c()} onChange={props.onConnChange} />
            <ServerTools conn={c()} />
            <ServerHelp conn={c()} />
          </>
        )}
      </Show>
    </Box>
  )
}
