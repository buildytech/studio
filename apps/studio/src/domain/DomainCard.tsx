import { For, Show, createSignal, onCleanup, type JSX } from "solid-js"
import type { DesktopDomainApply } from "@buildy/agent-contract"
import { ApiError } from "../chat/banner"
import { useHost } from "../host/context"
import { th, type HelpKey } from "../i18n/help"
import { Box, Button, Text } from "../primitives"
import { DomainFields, domainInput, domainReady, emptyDomainNames, type DomainNames } from "./DomainFields"

const POLL_MS = 1500

/**
 * Settings > Server > Domain and HTTPS (desktop app, ADR 0028 in vibechat-desktop): put the owner's names on the
 * saved server, which the setup wizard made before: root signs in with the app's admin key; the host checks the DNS
 * records, installs Caddy with on-demand TLS, opens 80 and 443, and the server gets its preview suffix and sites name.
 * Then Project settings > Domain appears. Running it again with the same names changes nothing.
 */
export function DomainCard(): JSX.Element {
  const host = useHost()
  const [shown, setShown] = createSignal(false)
  const [names, setNames] = createSignal<DomainNames>(emptyDomainNames())
  const [st, setSt] = createSignal<DesktopDomainApply | null>(null)
  const [error, setError] = createSignal("")
  const [confirm, setConfirm] = createSignal(false)
  let filled = false
  let timer: ReturnType<typeof setTimeout> | undefined
  onCleanup(() => clearTimeout(timer))

  const take = (d: DesktopDomainApply) => {
    setSt(d)
    if (!filled && d.domain) {
      filled = true
      setNames({ previewSuffix: d.domain.previewSuffix, sitesTarget: d.domain.sitesTarget, studioHost: d.domain.studioHost ?? "" })
    }
  }
  const poll = async () => {
    try {
      const d = await host.desktopDomain()
      take(d)
      setShown(true)
      if (d.state === "running") timer = setTimeout(() => void poll(), POLL_MS)
    } catch (e) {
      // 404: not in the desktop app, or an older app: the card stays hidden.
      if (!(e instanceof ApiError && e.status === 404)) setError(e instanceof Error ? e.message : String(e))
    }
  }
  if (typeof host.desktopDomain === "function") void poll()

  const running = () => st()?.state === "running"
  const input = () => domainInput(names())
  const apply = async () => {
    const d = input()
    if (!d || running()) return
    setError("")
    setConfirm(false)
    try {
      const r = await host.desktopDomainStart(d)
      filled = true
      take(r)
      if (r.state === "running") timer = setTimeout(() => void poll(), POLL_MS)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }
  const failure = () => (st()?.state === "failed" ? st()?.problem?.message ?? "" : "")

  return (
    <Show when={shown()}>
      <Box tag="section" class="settings-card" data-domain-card={st()?.state ?? "idle"}>
        <Text tag="h2" class="settings-card-title">{th("domain.title")}</Text>
        <Text class="settings-card-sub">{th("domain.lead")}</Text>
        <Show when={error() || failure()}>
          <Text class="form-error settings-banner" role="alert" data-domain-problem={st()?.problem?.code ?? ""}>{error() || failure()}</Text>
        </Show>
        <Box data-domain-form>
          <DomainFields value={names()} onChange={setNames} disabled={running()} address={st()?.address ?? ""}
            fieldClass="settings-field" labelClass="settings-card-title" inputClass="input mono" hintClass="settings-card-sub"
            words={{
              previewSuffix: th("domain.previewSuffix"),
              previewHint: th("domain.previewHint"),
              sitesTarget: th("domain.sitesTarget"),
              sitesHint: th("domain.sitesHint"),
              studioHost: th("domain.studioHost"),
              studioHint: th("domain.studioHint"),
              records: th("domain.records"),
            }} />
        </Box>
        <Show when={st() && st()!.state !== "idle"}>
          <Box tag="ul" class="settings-steps" data-domain-steps>
            <For each={st()!.steps}>
              {(s) => (
                <Box tag="li" data-step={s.id} data-state={s.state}>
                  {th(`domain.step.${s.id}` as HelpKey)}: {th(`domain.state.${s.state}` as HelpKey)}
                  <Show when={s.subs && s.subs.length > 0 && s.state !== "pending"}>
                    <Box tag="ul">
                      <For each={s.subs}>
                        {(u) => (
                          <Box tag="li" data-sub={u.id} data-state={u.state}>
                            {th(`domain.sub.${u.id}` as HelpKey)}: {th(`domain.state.${u.state}` as HelpKey)}
                          </Box>
                        )}
                      </For>
                    </Box>
                  </Show>
                </Box>
              )}
            </For>
          </Box>
          <Show when={st()!.state === "done" && st()!.domain}>
            <Text class="settings-card-sub" role="status" data-domain-done>
              {th("domain.done", { suffix: st()!.domain!.previewSuffix })}
            </Text>
          </Show>
        </Show>
        <Show when={confirm()}>
          <Text class="settings-card-sub" role="alert">{th("domain.confirm")}</Text>
        </Show>
        <Box class="settings-actions">
          <Show when={!confirm()} fallback={
            <>
              <Button class="btn primary" type="button" data-domain-yes onClick={() => void apply()}>{th("domain.apply")}</Button>
              <Button class="btn ghost" type="button" onClick={() => setConfirm(false)}>{th("domain.cancel")}</Button>
            </>
          }>
            <Button class="btn primary" type="button" data-domain-apply disabled={running() || !input() || !domainReady(names())}
              onClick={() => setConfirm(true)}>
              {running() ? th("domain.running") : th("domain.apply")}
            </Button>
          </Show>
        </Box>
      </Box>
    </Show>
  )
}
