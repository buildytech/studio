import { For, Show, createSignal, onCleanup, type JSX } from "solid-js"
import type { ManagedStatus } from "../../host/types"
import { api } from "../../api"
import { t } from "../../i18n"
import { tset, type SettingsKey } from "../../i18n/settings"
import { Box, Button, Checkbox, Input, Label, Link, Text } from "../../primitives"
import AdminPanel from "./AdminPanel"
import ConnectAgent from "./ConnectAgent"
import ManagedData from "./ManagedData"

/** The switch, in the host's order (ADR 0017); `smoke` and `rollback` are the undo paths. */
export const MANAGED_STEPS = ["backup", "provision", "migrate", "copy", "verify", "cutover"] as const

const LOCALE_RE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/

/** A BCP 47 tag the host accepts (`en`, `ru`, `en-US`); empty means `en`. */
export function validLocale(v: string): boolean {
  const s = v.trim()
  return s === "" || LOCALE_RE.test(s)
}

function checkKey(id: string): SettingsKey {
  return (["cluster", "starter", "mode", "data", "idle"].includes(id) ? `managed.check.${id}` : "managed.check.other") as SettingsKey
}

function stepKey(step: string): SettingsKey {
  return ([...MANAGED_STEPS, "smoke", "done", "rollback"] as string[]).includes(step) ? (`managed.step.${step}` as SettingsKey) : "managed.step.other"
}

/**
 * Project settings, Managed mode (the host's ADR 0017, server only): the project leaves its SQLite file for its own
 * PostgreSQL database on the server and serves the read-only codex API (`/api/v1`). The switch runs on the host and
 * leaves the project on SQLite if anything fails; rollback puts the pre-switch SQLite back and drops the database.
 */
export default function Managed(props: { projectId: string }): JSX.Element {
  const [state, setState] = createSignal<ManagedStatus | null>(null)
  const [error, setError] = createSignal("")
  const [notice, setNotice] = createSignal("")
  const [busy, setBusy] = createSignal(false)
  const [locale, setLocale] = createSignal("")
  const [agree, setAgree] = createSignal(false)
  const [agreeRollback, setAgreeRollback] = createSignal(false)
  let timer: ReturnType<typeof setTimeout> | undefined
  let disposed = false
  onCleanup(() => {
    disposed = true
    if (timer) clearTimeout(timer)
  })

  const load = async () => {
    try {
      const s = await api.managed(props.projectId)
      if (disposed) return
      setState(s)
      if (!locale() && s.locale) setLocale(s.locale)
      setError("")
      if (s.state === "switching") timer = setTimeout(() => void load(), 1500)
    } catch (e) {
      if (!disposed) setError(e instanceof Error ? e.message : String(e))
    }
  }
  void load()

  const switchNow = async () => {
    if (busy() || !validLocale(locale())) return
    setBusy(true)
    setError("")
    setNotice("")
    try {
      await api.switchManaged(props.projectId, locale().trim() || "en")
      setAgree(false)
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : tset("managed.switchFailed"))
    } finally {
      setBusy(false)
    }
  }

  const rollback = async () => {
    if (busy()) return
    setBusy(true)
    setError("")
    setNotice("")
    try {
      const r = await api.rollbackManaged(props.projectId)
      setAgreeRollback(false)
      setNotice(tset("managed.rolledBack", { backup: r.restoredFrom }))
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : tset("managed.rollbackFailed"))
    } finally {
      setBusy(false)
    }
  }

  const apiUrl = () => {
    const s = state()
    if (!s?.origin) return ""
    return s.origin.replace(/\/+$/, "") + s.apiPath
  }
  const stepIndex = () => MANAGED_STEPS.indexOf((state()?.step ?? "") as (typeof MANAGED_STEPS)[number])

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
            <Show when={!s().available}>
              <Text class="settings-card-sub" data-managed-unavailable>{tset("managed.unavailable")}</Text>
            </Show>

            <AdminPanel projectId={props.projectId} />

            <Box tag="section" class="settings-card" aria-labelledby="managed-state-title" data-managed-state={s().state}>
              <Text tag="h2" id="managed-state-title" class="settings-card-title">{tset(`managed.state.${s().state}` as SettingsKey)}</Text>
              <Text class="settings-card-sub">{tset(`managed.state.${s().state}.lead` as SettingsKey)}</Text>
              <Show when={s().state === "on"}>
                <Text class="settings-card-sub">{tset("managed.database", { name: s().database ?? "", version: s().cluster?.version ?? "" })}</Text>
                <Text class="settings-card-sub">{tset("managed.copied", { tables: s().tables?.length ?? 0, rows: s().rows ?? 0 })}</Text>
                <Show when={apiUrl()}>
                  <Text class="settings-card-sub">
                    {tset("managed.api")}{" "}
                    <Link href={apiUrl() + "/manifest"} target="_blank" rel="noopener noreferrer" data-managed-api>{apiUrl()}</Link>
                  </Text>
                </Show>
                <Text class="settings-card-sub">{tset("managed.locale.current", { locale: s().locale ?? "en" })}</Text>
              </Show>
              <Show when={s().state === "failed" && s().error}>
                <Text class="form-error" role="alert" data-managed-error>{s().error}</Text>
              </Show>
            </Box>

            <Show when={s().state === "switching"}>
              <Box tag="section" class="settings-card" aria-labelledby="managed-progress-title">
                <Text tag="h2" id="managed-progress-title" class="settings-card-title">{tset("managed.progress")}</Text>
                <Box tag="ol" class="settings-steps" data-managed-progress>
                  <For each={MANAGED_STEPS}>
                    {(step, i) => (
                      <Box tag="li" data-managed-step={step} data-done={i() < stepIndex() ? "" : undefined} aria-current={i() === stepIndex() ? "step" : undefined}>
                        <Text tag="span">{(i() < stepIndex() ? "✓ " : i() === stepIndex() ? "… " : "") + tset(stepKey(step))}</Text>
                      </Box>
                    )}
                  </For>
                </Box>
                <Show when={stepIndex() < 0 && s().step}>
                  <Text class="settings-card-sub">{tset(stepKey(s().step!))}</Text>
                </Show>
              </Box>
            </Show>

            <Show when={s().available && (s().state === "off" || s().state === "failed")}>
              <Box tag="section" class="settings-card" aria-labelledby="managed-switch-title">
                <Text tag="h2" id="managed-switch-title" class="settings-card-title">{tset("managed.switchTitle")}</Text>
                <Text class="settings-card-sub">{tset("managed.switchLead")}</Text>
                <Box tag="ul" class="settings-checks" data-managed-checks>
                  <For each={s().checks ?? []}>
                    {(c) => (
                      <Box tag="li" data-managed-check={c.id} data-ok={c.ok ? "" : undefined}>
                        <Text tag="span">{(c.ok ? "✓ " : "✗ ") + tset(checkKey(c.id))}</Text>
                        <Show when={c.message}>
                          <Text tag="span" class="settings-card-sub">{" — " + c.message}</Text>
                        </Show>
                      </Box>
                    )}
                  </For>
                </Box>
                <Label class="settings-field">
                  <Text tag="span" class="settings-card-title">{tset("managed.locale")}</Text>
                  <Input
                    class="input"
                    value={locale()}
                    placeholder={tset("managed.locale.placeholder")}
                    spellcheck={false}
                    autocomplete="off"
                    data-managed-locale
                    disabled={busy()}
                    onInput={(e) => setLocale(e.currentTarget.value)}
                  />
                  <Text tag="span" class="settings-card-sub">{tset("managed.localeHint")}</Text>
                </Label>
                <Show when={!validLocale(locale())}>
                  <Text class="form-error" role="alert" data-managed-problem>{tset("managed.localeBad")}</Text>
                </Show>
                <Label class="settings-check">
                  <Checkbox checked={agree()} disabled={busy()} data-managed-agree onChange={(e) => setAgree(e.currentTarget.checked)} />
                  <Text tag="span">{tset("managed.agree")}</Text>
                </Label>
                <Box class="settings-actions">
                  <Button
                    class="btn"
                    type="button"
                    data-managed-switch
                    disabled={busy() || !s().canSwitch || !agree() || !validLocale(locale())}
                    onClick={() => void switchNow()}
                  >
                    {busy() ? tset("managed.switching") : tset("managed.switch")}
                  </Button>
                </Box>
              </Box>
            </Show>

            <Show when={s().state === "on"}>
              <ConnectAgent projectId={props.projectId} />
            </Show>

            <Show when={s().state === "on"}>
              <ManagedData projectId={props.projectId} />
            </Show>

            <Show when={s().state === "on"}>
              <Box tag="section" class="settings-card" aria-labelledby="managed-rollback-title">
                <Text tag="h2" id="managed-rollback-title" class="settings-card-title">{tset("managed.rollbackTitle")}</Text>
                <Text class="settings-card-sub">{tset("managed.rollbackLead", { backup: s().backupId ?? "" })}</Text>
                <Label class="settings-check">
                  <Checkbox checked={agreeRollback()} disabled={busy()} data-managed-agree-rollback onChange={(e) => setAgreeRollback(e.currentTarget.checked)} />
                  <Text tag="span">{tset("managed.rollbackAgree")}</Text>
                </Label>
                <Box class="settings-actions">
                  <Button
                    class="btn ghost"
                    type="button"
                    data-managed-rollback
                    disabled={busy() || !s().canRollback || !agreeRollback()}
                    onClick={() => void rollback()}
                  >
                    {tset("managed.rollback")}
                  </Button>
                </Box>
              </Box>
            </Show>
          </>
        )}
      </Show>
    </Box>
  )
}
