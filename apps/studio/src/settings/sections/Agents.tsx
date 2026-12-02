import { For, Show, createSignal, type JSX } from "solid-js"
import { A } from "@solidjs/router"
import type { AgentEntry, AgentSettings, AgentSettingsPatch } from "@buildy/agent-contract"
import { api } from "../../api"
import { t } from "../../i18n"
import { tset } from "../../i18n/settings"
import { Box, Checkbox, Label, Radio, Text } from "../../primitives"
import { AGENT_STATUS_HINT, AGENT_STATUS_LABEL, nextEnabled, nextHidden } from "../agent-status"

/**
 * Agents (server): which of the agents this edition allows are on, which one new chats use, and which models the chat
 * lists. The chat itself has no picker, only a badge of the current agent.
 */
export default function Agents(): JSX.Element {
  const [state, setState] = createSignal<AgentSettings | null>(null)
  const [error, setError] = createSignal("")
  const [notice, setNotice] = createSignal("")
  const [busy, setBusy] = createSignal(false)

  void api
    .agentSettings()
    .then(setState)
    .catch((e) => setError(e instanceof Error ? e.message : String(e)))

  const apply = async (patch: AgentSettingsPatch) => {
    if (busy()) return
    setBusy(true)
    setError("")
    setNotice("")
    try {
      setState(await api.putAgentSettings(patch))
      setNotice(tset("agents.saved"))
    } catch (e) {
      setError(e instanceof Error ? e.message : tset("agents.saveFailed"))
    } finally {
      setBusy(false)
    }
  }

  const enabledIds = (s: AgentSettings) => s.agents.filter((a) => a.enabled).map((a) => a.runtime)

  const toggle = (s: AgentSettings, a: AgentEntry, on: boolean) => {
    const next = nextEnabled(enabledIds(s), a.runtime, on, s.default)
    if (next) void apply(next)
  }

  return (
    <Box class="settings-cards">
      <Show when={error()}>
        <Text class="form-error settings-banner" role="alert">{error()}</Text>
      </Show>
      <Show when={notice()}>
        <Text class="settings-notice" role="status">{notice()}</Text>
      </Show>
      <Show when={state()} fallback={<Show when={!error()}><Text class="muted">{t("common.loading")}</Text></Show>}>
        {(s) => (
          <Show when={s().agents.length > 0} fallback={<Text class="settings-card-sub">{tset("agents.empty")}</Text>}>
            <Text class="settings-card-sub">{tset("agents.allowedLead")}</Text>
            <For each={s().agents}>
              {(a) => {
                const hint = () => AGENT_STATUS_HINT[a.status]
                return (
                  <Box tag="section" class="settings-card" aria-labelledby={`settings-agent-${a.runtime}`}>
                    <Text tag="h2" id={`settings-agent-${a.runtime}`} class="settings-card-title">{a.label}</Text>
                    <Text class="settings-card-sub" data-agent-status={a.status}>
                      {tset(AGENT_STATUS_LABEL[a.status])}
                      <Show when={s().default === a.runtime}>{" · "}{tset("agents.defaultBadge")}</Show>
                    </Text>
                    <Show when={hint()}>{(k) => <Text class="settings-card-sub">{tset(k())}</Text>}</Show>
                    <Show when={a.status === "no_key" || a.status === "missing_bridge"}>
                      <A class="btn ghost" href="/settings/models">{tset("agents.openModels")}</A>
                    </Show>
                    <Label class="settings-check">
                      <Checkbox
                        checked={a.enabled}
                        disabled={busy()}
                        onChange={(e) => toggle(s(), a, e.currentTarget.checked)}
                      />
                      <Text tag="span">{tset("agents.enable")}</Text>
                    </Label>
                    <Label class="settings-check">
                      <Radio
                        name="settings-agent-default"
                        value={a.runtime}
                        checked={s().default === a.runtime}
                        disabled={busy() || !a.enabled}
                        onChange={() => void apply({ default: a.runtime })}
                      />
                      <Text tag="span">{tset("agents.defaultFor")}</Text>
                    </Label>
                    <Show when={!a.enabled}>
                      <Text class="settings-card-sub">{tset("agents.defaultOff")}</Text>
                    </Show>
                    <Show when={a.enabled}>
                      <Box tag="fieldset" class="settings-fieldset">
                        <Text tag="legend" class="settings-card-title">{tset("agents.modelsTitle")}</Text>
                        <Show when={a.models.length > 0} fallback={<Text class="settings-card-sub">{tset("agents.noModels")}</Text>}>
                          <Text class="settings-card-sub">{tset("agents.modelsLead")}</Text>
                          <For each={a.models}>
                            {(m) => (
                              <Label class="settings-check">
                                <Checkbox
                                  checked={!m.hidden}
                                  disabled={busy()}
                                  onChange={(e) => void apply({ hiddenModels: nextHidden(s().hiddenModels, m.id, e.currentTarget.checked) })}
                                />
                                <Text tag="span">{m.label || m.id}</Text>
                              </Label>
                            )}
                          </For>
                        </Show>
                      </Box>
                    </Show>
                  </Box>
                )
              }}
            </For>
          </Show>
        )}
      </Show>
    </Box>
  )
}
