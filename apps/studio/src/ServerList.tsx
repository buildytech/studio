import { For, Show, createSignal, type JSX } from "solid-js"
import type { DesktopServer, DesktopServers } from "@buildy/agent-contract"
import { ApiError } from "./chat/banner"
import { t } from "./i18n"
import { Box, Button, Checkbox, Label, Text } from "./primitives"

/**
 * The start screen's saved servers (ADR 0023 in vibechat-desktop): one row per server with Connect and Forget, Add
 * server, and the multi-server toggle. Only the app's own origin answers these routes; a server's Studio never shows
 * this card. In single-server mode only the toggle shows.
 */
export function ServerList(props: {
  servers: DesktopServers
  busy: boolean
  onConnect: (s: DesktopServer) => void
  onEdit: (s: DesktopServer) => void
  onForget: (s: DesktopServer) => void
  onAdd: () => void
  onMode: (multiServer: boolean) => Promise<void>
}): JSX.Element {
  const [modeError, setModeError] = createSignal("")
  const toggle = async (on: boolean) => {
    setModeError("")
    try {
      await props.onMode(on)
    } catch (e) {
      setModeError(e instanceof ApiError && e.status === 409 ? t("servers.modeOffRefused") : e instanceof Error ? e.message : String(e))
    }
  }
  return (
    <Box tag="section" class="settings-card" data-server-list>
      <Text tag="h2" class="settings-card-title">{t("servers.title")}</Text>
      <Label class="shell-switch" title={t("servers.modeHint")}>
        <Checkbox role="switch" checked={props.servers.multiServer} disabled={props.busy}
          onChange={(e) => void toggle(e.currentTarget.checked)} data-server-mode />
        <Text tag="span">{t("servers.mode")}</Text>
      </Label>
      <Text class="settings-card-sub">{t("servers.modeHint")}</Text>
      <Show when={modeError()}>
        <Text class="form-error settings-banner" role="alert">{modeError()}</Text>
      </Show>
      <Show when={props.servers.multiServer}>
        <Text class="settings-card-sub">{t("servers.lead")}</Text>
        <Show when={props.servers.servers.length > 0} fallback={<Text class="settings-card-sub">{t("servers.empty")}</Text>}>
          <Box tag="ul" class="shell-servers" data-servers>
            <For each={props.servers.servers}>
              {(s) => (
                <Box tag="li" class="shell-server" data-server={s.id}>
                  <Text class="settings-masked">
                    <Text tag="strong">{s.label || s.address}</Text>{" "}
                    <Text tag="code">{s.user}@{s.address}</Text>
                    <Show when={s.connected}>{" · "}{t("servers.connected")}</Show>
                    <Show when={!s.connected && s.current}>{" · "}{t("servers.current")}</Show>
                  </Text>
                  <Show when={!s.tokenSaved}>
                    <Text class="settings-card-sub">{t("servers.noToken")}</Text>
                  </Show>
                  <Box class="settings-actions">
                    <Button class="btn primary" type="button" disabled={props.busy || !s.tokenSaved}
                      onClick={() => props.onConnect(s)} data-server-connect>
                      {t("servers.connect")}
                    </Button>
                    <Button class="btn ghost" type="button" disabled={props.busy} onClick={() => props.onEdit(s)}>
                      {t("servers.edit")}
                    </Button>
                    <Button class="btn ghost" type="button" disabled={props.busy} onClick={() => props.onForget(s)} data-server-forget>
                      {t("servers.forget")}
                    </Button>
                  </Box>
                </Box>
              )}
            </For>
          </Box>
        </Show>
        <Box class="settings-actions">
          <Button class="btn ghost" type="button" disabled={props.busy} onClick={() => props.onAdd()} data-server-add>
            {t("servers.add")}
          </Button>
        </Box>
      </Show>
    </Box>
  )
}
