import { For, Show, createSignal, type JSX } from "solid-js"
import type { AgentEntry, AgentSettings } from "@buildy/agent-contract"
import { api } from "../../api"
import { t } from "../../i18n"
import { tset, type SettingsKey } from "../../i18n/settings"
import { Box, Button, Input, Label, Text } from "../../primitives"
import { AGENT_STATUS_HINT, AGENT_STATUS_LABEL } from "../agent-status"

/**
 * Models and keys (server): one card per agent of this edition, driven by what the server reports (GET /me/agents).
 * An agent with a key slot (Cursor) takes its key here; an agent whose provider keys are server environment
 * variables (Pi) only shows its status. The key is never shown again after it is saved.
 */
export default function Models(): JSX.Element {
  const [state, setState] = createSignal<AgentSettings | null>(null)
  const [drafts, setDrafts] = createSignal<Record<string, string>>({})
  const [busyId, setBusyId] = createSignal<string | null>(null)
  const [error, setError] = createSignal("")
  const [notice, setNotice] = createSignal("")

  const reload = () => api.agentSettings().then(setState)
  void reload().catch((e) => setError(e instanceof Error ? e.message : String(e)))

  const run = async (a: AgentEntry, op: () => Promise<void>, failed: SettingsKey) => {
    if (busyId()) return
    setBusyId(a.runtime)
    setError("")
    setNotice("")
    try {
      await op()
      await reload()
    } catch (e) {
      setError(e instanceof Error ? e.message : tset(failed))
    } finally {
      setBusyId(null)
    }
  }

  const save = (a: AgentEntry) => {
    const cred = a.credential
    const value = (drafts()[a.runtime] ?? "").trim()
    if (!cred || !value) return
    void run(a, async () => {
      await api.putMyCredential(a.runtime, cred.providerId, value)
      setDrafts((d) => ({ ...d, [a.runtime]: "" }))
      setNotice(tset("models.keySaved", { name: cred.label }))
    }, "models.saveFailed")
  }

  const remove = (a: AgentEntry) => {
    const cred = a.credential
    if (!cred) return
    void run(a, async () => {
      await api.deleteMyCredential(a.runtime, cred.providerId)
      setNotice(tset("models.keyRemoved", { name: cred.label }))
    }, "models.deleteFailed")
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
          <>
            <Show when={s().agents.length > 0 && !s().agents.some((a) => a.credential)}>
              <Text class="settings-card-sub">{tset("models.noSlots")}</Text>
            </Show>
            <For each={s().agents}>
              {(a) => {
                const busy = () => busyId() === a.runtime
                const hint = () => AGENT_STATUS_HINT[a.status]
                return (
                  <Box tag="section" class="settings-card" aria-labelledby={`settings-key-${a.runtime}`}>
                    <Text tag="h2" id={`settings-key-${a.runtime}`} class="settings-card-title">{a.credential?.label ?? a.label}</Text>
                    <Text class="settings-card-sub" data-agent-status={a.status}>{tset(AGENT_STATUS_LABEL[a.status])}</Text>
                    <Show when={a.status === "missing_bridge"}>
                      <Text class="settings-card-sub form-error" role="alert">{tset("models.slotMissingBridge")}</Text>
                    </Show>
                    <Show when={a.status !== "missing_bridge" && hint()}>{(k) => <Text class="settings-card-sub">{tset(k())}</Text>}</Show>
                    <Show when={a.credential} fallback={<Text class="settings-card-sub">{tset("models.piBlurb")}</Text>}>
                      {(cred) => (
                        <>
                          <Text class="settings-card-sub">{tset("models.cursorBlurb")}</Text>
                          <Text class="settings-card-sub">{tset("models.leadRemote")}</Text>
                          <Show when={cred().saved}>
                            <Text class="settings-masked">
                              {tset("models.savedKey")} <Text tag="code">{cred().masked ?? ""}</Text>
                            </Text>
                          </Show>
                          <Label class="field">
                            {cred().saved ? tset("models.replaceKey") : tset("models.apiKey")}
                            <Input
                              class="input"
                              type="password"
                              autocomplete="off"
                              placeholder={tset("models.keyPlaceholder")}
                              value={drafts()[a.runtime] ?? ""}
                              onInput={(e) => setDrafts((d) => ({ ...d, [a.runtime]: e.currentTarget.value }))}
                            />
                          </Label>
                          <Box class="settings-actions">
                            <Button class="btn primary" type="button" disabled={busy() || !(drafts()[a.runtime] ?? "").trim()} onClick={() => save(a)}>
                              {busy() ? t("common.saving") : t("common.save")}
                            </Button>
                            <Show when={cred().saved}>
                              <Button class="btn ghost" type="button" disabled={busy()} onClick={() => remove(a)}>
                                {t("common.remove")}
                              </Button>
                            </Show>
                          </Box>
                        </>
                      )}
                    </Show>
                  </Box>
                )
              }}
            </For>
          </>
        )}
      </Show>
    </Box>
  )
}
