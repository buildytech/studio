import { For, Show, createSignal, onCleanup, type JSX } from "solid-js"
import type { DesktopAdminKey, DesktopEditionApply } from "@buildy/agent-contract"
import { ApiError } from "../chat/banner"
import { useHost } from "../host/context"
import { th, type HelpKey } from "../i18n/help"
import { Box, Button, Text } from "../primitives"
import { EditionPicker, SETTINGS_EDITION_CLASSES, keysEntered, type EditionChoice } from "./EditionPicker"

const POLL_MS = 1500

/**
 * Settings > Server > Edition (desktop app, BUI-59 in vibechat-desktop): apply an edition.json of the configurator to
 * the saved server, which the setup wizard made before: root signs in with the app's admin key; the server gets the
 * contour, the keys and Pi, the egress allowlist its provider hosts; projects and data stay as they are.
 */
export function EditionCard(): JSX.Element {
  const host = useHost()
  const [shown, setShown] = createSignal(false)
  const [choice, setChoice] = createSignal<EditionChoice | null>(null)
  const [st, setSt] = createSignal<DesktopEditionApply | null>(null)
  const [error, setError] = createSignal("")
  const [confirm, setConfirm] = createSignal(false)
  /** The admin key state (root signs in with it); undefined until known. */
  const [adminKey, setAdminKey] = createSignal<DesktopAdminKey | null>(null)
  if (typeof host.desktopAdminKey === "function") {
    void host.desktopAdminKey().then(setAdminKey).catch(() => undefined)
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  onCleanup(() => clearTimeout(timer))

  const poll = async () => {
    try {
      const e = await host.desktopEdition()
      setSt(e)
      setShown(true)
      if (e.state === "running") timer = setTimeout(() => void poll(), POLL_MS)
    } catch (e) {
      // 404: not in the desktop app, or an older app — the card stays hidden.
      if (!(e instanceof ApiError && e.status === 404)) setError(e instanceof Error ? e.message : String(e))
    }
  }
  if (typeof host.desktopEdition === "function") void poll()

  const running = () => st()?.state === "running"
  /** Why Apply is off (shown under the button), or "" when it is on. */
  const blocker = (): string => {
    if (running()) return th("edition.reason.running")
    if (adminKey()?.state === "none") return th("edition.reason.noAdminKey")
    if (!choice()) return th("edition.reason.noFile")
    return ""
  }
  const apply = async () => {
    const c = choice()
    if (!c || running()) return
    setError("")
    setConfirm(false)
    try {
      const e = await host.desktopEditionStart({ edition: c.edition, keys: c.keys })
      setChoice({ ...c, keys: {} })
      setSt(e)
      if (e.state === "running") timer = setTimeout(() => void poll(), POLL_MS)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <Show when={shown()}>
      <Box tag="section" class="settings-card" data-edition-card={st()?.state ?? "idle"}>
        <Text tag="h2" class="settings-card-title">{th("edition.title")}</Text>
        <Text class="settings-card-sub">{th("edition.lead")}</Text>
        <Show when={error() || (st()?.state === "failed" ? st()?.problem?.message : "")}>
          <Text class="form-error settings-banner" role="alert">{error() || st()?.problem?.message}</Text>
        </Show>
        <EditionPicker disabled={running()} value={choice()} onChange={setChoice} parse={(x) => host.desktopEditionParse(x)}
          words={{
            file: th("edition.file"),
            hint: th("edition.hint"),
            keysTitle: th("edition.keys"),
            keyHint: th("edition.keyHint"),
            choose: th("edition.choose"),
            none: th("edition.none"),
            optional: th("edition.optional"),
            skipNote: th("edition.skipNote"),
            count: (n, total) => th("edition.count", { n, total }),
            summary: (i) => th("edition.summary", { edition: i.edition, contour: i.contour, agent: i.pi ? "Pi" : "Cursor SDK" }),
          }} classes={SETTINGS_EDITION_CLASSES} />
        <Show when={st() && st()!.state !== "idle"}>
          <Box tag="ul" class="settings-steps" data-edition-steps>
            <For each={st()!.steps}>
              {(s) => (
                <Box tag="li" data-step={s.id} data-state={s.state}>
                  {th(`edition.step.${s.id}` as HelpKey)}: {th(`edition.state.${s.state}` as HelpKey)}
                  <Show when={s.detail}>{" "}<Text tag="span" class="settings-card-sub">{s.detail}</Text></Show>
                </Box>
              )}
            </For>
          </Box>
          <Show when={st()!.state === "done"}>
            <Text class="settings-card-sub" role="status">{th("edition.done", { edition: st()!.edition ?? "" })}</Text>
          </Show>
        </Show>
        <Show when={confirm()}>
          <Text class="settings-card-sub" role="alert">{th("edition.confirm")}</Text>
        </Show>
        <Box class="settings-actions">
          <Show when={!confirm()} fallback={
            <>
              <Button class="btn primary" type="button" data-edition-yes onClick={() => void apply()}>{th("edition.apply")}</Button>
              <Button class="btn ghost" type="button" onClick={() => setConfirm(false)}>{th("edition.cancel")}</Button>
            </>
          }>
            <Button class="btn primary" type="button" data-edition-apply disabled={blocker() !== ""}
              onClick={() => setConfirm(true)}>
              {running() ? th("edition.running") : th("edition.apply")}
            </Button>
          </Show>
        </Box>
        <Show when={blocker()}>
          {(r) => <Text class="settings-card-sub" role="status" data-edition-reason>{r()}</Text>}
        </Show>
        <Show when={!blocker() && choice() && choice()!.info.keyNames.length > 0 && keysEntered(choice()!) === 0}>
          <Text class="settings-card-sub" data-edition-reason="nokeys">{th("edition.reason.noKeys")}</Text>
        </Show>
      </Box>
    </Show>
  )
}
