import { For, Show, createSignal, type JSX } from "solid-js"
import type { NetworkSettings } from "../../host/types"
import { api } from "../../api"
import { t } from "../../i18n"
import { tset } from "../../i18n/settings"
import { Box, Button, Checkbox, Label, Radio, Text, Textarea } from "../../primitives"
import { MODE_HINT, MODE_LABEL, NETWORK_MODES, checkDraft, closedInAllowlist, sameDraft, toDraft, toPolicy, type NetworkDraft } from "../network-form"

/**
 * Project settings, Network & tools (the host's ADR 0014): the network of the agent's shell (closed, allowlist, open)
 * and the install tools the host runs for the agent outside its sandbox (ui8kit add, bun add of allowlisted packages,
 * @fontsource fonts). Kept per project by the host; applies from the agent's next run.
 */
export default function Network(props: { projectId: string }): JSX.Element {
  const [state, setState] = createSignal<NetworkSettings | null>(null)
  const [draft, setDraft] = createSignal<NetworkDraft | null>(null)
  const [error, setError] = createSignal("")
  const [notice, setNotice] = createSignal("")
  const [busy, setBusy] = createSignal(false)

  const load = (s: NetworkSettings) => {
    setState(s)
    setDraft(toDraft(s.policy))
  }
  void api
    .network(props.projectId)
    .then(load)
    .catch((e) => setError(e instanceof Error ? e.message : String(e)))

  const edit = (patch: Partial<NetworkDraft>) => {
    setNotice("")
    setDraft((d) => (d ? { ...d, ...patch } : d))
  }
  const problem = () => {
    const d = draft()
    const s = state()
    if (!d || !s) return ""
    const p = checkDraft(d, s.limits)
    return p ? tset(p.key, p.vars) : ""
  }
  const dirty = () => {
    const d = draft()
    const s = state()
    return !!d && !!s && !sameDraft(d, toDraft(s.policy))
  }

  const save = async () => {
    const d = draft()
    if (!d || busy() || problem()) return
    setBusy(true)
    setError("")
    setNotice("")
    try {
      load(await api.putNetwork(props.projectId, toPolicy(d)))
      setNotice(tset("network.saved"))
    } catch (e) {
      setError(e instanceof Error ? e.message : tset("network.saveFailed"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Box class="settings-cards">
      <Show when={error()}>
        <Text class="form-error settings-banner" role="alert">{error()}</Text>
      </Show>
      <Show when={notice()}>
        <Text class="settings-notice" role="status">{notice()}</Text>
      </Show>
      <Show when={state() && draft()} fallback={<Show when={!error()}><Text class="muted">{t("common.loading")}</Text></Show>}>
        <Box tag="section" class="settings-card" aria-labelledby="network-mode-title">
          <Text tag="h2" id="network-mode-title" class="settings-card-title">{tset("network.modeTitle")}</Text>
          <Text class="settings-card-sub">{tset("network.modeLead")}</Text>
          <Box role="radiogroup" aria-labelledby="network-mode-title">
            <For each={NETWORK_MODES}>
              {(m) => (
                <Box class="settings-option">
                  <Label class="settings-check">
                    <Radio
                      name="network-mode"
                      value={m}
                      checked={draft()!.mode === m}
                      disabled={busy()}
                      data-network-mode={m}
                      onChange={() => edit({ mode: m })}
                    />
                    <Text tag="span">{tset(MODE_LABEL[m])}</Text>
                  </Label>
                  <Text class="settings-card-sub">{tset(MODE_HINT[m])}</Text>
                </Box>
              )}
            </For>
          </Box>
          <Show when={draft()!.mode === "allowlist"}>
            <Label class="settings-field">
              <Text tag="span" class="settings-card-title">{tset("network.hosts")}</Text>
              <Textarea
                class="input settings-list"
                rows={4}
                value={draft()!.hosts}
                spellcheck={false}
                autocomplete="off"
                placeholder={tset("network.hosts.placeholder")}
                data-network-list="hosts"
                disabled={busy()}
                onInput={(e) => edit({ hosts: e.currentTarget.value })}
              />
              <Text tag="span" class="settings-card-sub">{tset("network.hostsHint")}</Text>
            </Label>
            <For each={closedInAllowlist(state()!.runtimes)}>
              {(r) => <Text class="settings-card-sub" data-network-closed={r.runtime}>{tset("network.noHostFilter", { runtime: r.label })}</Text>}
            </For>
          </Show>
        </Box>

        <Box tag="section" class="settings-card" aria-labelledby="network-tools-title">
          <Text tag="h2" id="network-tools-title" class="settings-card-title">{tset("network.toolsTitle")}</Text>
          <Text class="settings-card-sub">{tset("network.toolsLead")}</Text>
          <Label class="settings-check">
            <Checkbox checked={draft()!.ui8kit} disabled={busy()} data-network-tool="ui8kit" onChange={(e) => edit({ ui8kit: e.currentTarget.checked })} />
            <Text tag="span">{tset("network.tool.ui8kit")}</Text>
          </Label>
          <Text class="settings-card-sub">{tset("network.tool.ui8kit.hint", { cli: state()!.ui8kitCli })}</Text>

          <Label class="settings-check">
            <Checkbox checked={draft()!.bunAdd} disabled={busy()} data-network-tool="bunAdd" onChange={(e) => edit({ bunAdd: e.currentTarget.checked })} />
            <Text tag="span">{tset("network.tool.bunAdd")}</Text>
          </Label>
          <Show when={draft()!.bunAdd}>
            <Label class="settings-field">
              <Text tag="span" class="settings-card-title">{tset("network.packages")}</Text>
              <Textarea
                class="input settings-list"
                rows={4}
                value={draft()!.packages}
                spellcheck={false}
                autocomplete="off"
                placeholder={tset("network.packages.placeholder")}
                data-network-list="packages"
                disabled={busy()}
                onInput={(e) => edit({ packages: e.currentTarget.value })}
              />
              <Text tag="span" class="settings-card-sub">{tset("network.packagesHint")}</Text>
            </Label>
          </Show>

          <Label class="settings-check">
            <Checkbox checked={draft()!.fontsTool} disabled={busy()} data-network-tool="fonts" onChange={(e) => edit({ fontsTool: e.currentTarget.checked })} />
            <Text tag="span">{tset("network.tool.fonts")}</Text>
          </Label>
          <Show when={draft()!.fontsTool}>
            <Label class="settings-field">
              <Text tag="span" class="settings-card-title">{tset("network.fonts")}</Text>
              <Textarea
                class="input settings-list"
                rows={3}
                value={draft()!.fonts}
                spellcheck={false}
                autocomplete="off"
                placeholder={tset("network.fonts.placeholder")}
                data-network-list="fonts"
                disabled={busy()}
                onInput={(e) => edit({ fonts: e.currentTarget.value })}
              />
              <Text tag="span" class="settings-card-sub">{tset("network.fontsHint")}</Text>
            </Label>
          </Show>
        </Box>

        <Show when={problem()}>
          <Text class="form-error" role="alert" data-network-problem>{problem()}</Text>
        </Show>
        <Box class="settings-actions">
          <Button class="btn" type="button" data-network-save disabled={busy() || !dirty() || !!problem()} onClick={() => void save()}>
            {busy() ? tset("network.saving") : tset("network.save")}
          </Button>
          <Button class="btn ghost" type="button" disabled={busy() || !dirty()} onClick={() => setDraft(toDraft(state()!.policy))}>
            {tset("network.revert")}
          </Button>
          <Button class="btn ghost" type="button" disabled={busy()} onClick={() => edit(toDraft(state()!.defaults))}>
            {tset("network.defaults")}
          </Button>
        </Box>
        <Text class="settings-card-sub">{tset("network.nextRun")}</Text>
      </Show>
    </Box>
  )
}
