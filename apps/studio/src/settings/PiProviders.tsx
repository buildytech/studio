import { For, Show, createSignal, type JSX } from "solid-js"
import type { PiProvider, PiProvidersState, PiProviderTestResult } from "@buildy/agent-contract"
import { api } from "../api"
import { ApiError } from "../chat/banner"
import { tset } from "../i18n/settings"
import { Box, Button, Checkbox, Input, Label, Radio, Select, SelectOption, Text } from "../primitives"
import { EgressOffer } from "./EgressOffer"
import {
  editForm,
  isCustom,
  newForm,
  newProviderId,
  picksAfterTest,
  presetOf,
  presetOptions,
  saveInput,
  testEgressNeed,
  togglePick,
  type ProviderForm,
} from "./pi-providers"

/**
 * Settings > Agents > Pi > Providers (vibechat-desktop ADR 0027): the Pi contour's providers after install. The key
 * field is write-only (the server answers whether a key is stored, never the key); Test lists the provider's models
 * through the server; a host the container's egress refuses is offered for the allowlist (ADR 0026, the desktop app
 * asks the OS to confirm); the contour's policy keeps a refused zone visible with its reason. Apply restarts the
 * server with the saved set, without a reinstall.
 */
export function PiProviders(): JSX.Element {
  const [state, setState] = createSignal<PiProvidersState | null>(null)
  const [absent, setAbsent] = createSignal(false)
  const [error, setError] = createSignal("")
  const [notice, setNotice] = createSignal("")
  const [busy, setBusy] = createSignal(false)
  const [form, setForm] = createSignal<ProviderForm | null>(null)
  const [tested, setTested] = createSignal<PiProviderTestResult | null>(null)
  const [restarting, setRestarting] = createSignal(false)

  const load = async () => {
    try {
      setState(await api.piProviders())
      setAbsent(false)
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setAbsent(true)
      else setError(e instanceof Error ? e.message : String(e))
    }
  }
  void load()

  const run = async (fn: () => Promise<void>) => {
    if (busy()) return
    setBusy(true)
    setError("")
    setNotice("")
    try {
      await fn()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const patch = (p: Partial<ProviderForm>) => setForm((f) => (f ? { ...f, ...p } : f))

  const choosePreset = (s: PiProvidersState, id: string) => {
    const f = form()
    const next = newForm(s, id)
    setForm({ ...next, id: f?.id ?? "", key: f?.key ?? "" })
    setTested(null)
  }

  const test = () =>
    run(async () => {
      const f = form()
      if (!f) return
      const r = await api.testPiProvider({
        id: f.id || undefined,
        preset: f.preset,
        baseUrl: isCustom(f) ? f.baseUrl.trim() : undefined,
        scope: f.preset === "gigachat" ? f.scope : undefined,
        key: f.key.trim() || undefined,
      })
      setTested(r)
      if (r.ok) patch({ picks: picksAfterTest(f.picks, r) })
    })

  const save = (s: PiProvidersState) =>
    run(async () => {
      const f = form()
      if (!f) return
      const next = await api.savePiProvider(newProviderId(s, f), saveInput(f))
      setState(next)
      setForm(null)
      setTested(null)
      setNotice(tset("pi.saved"))
    })

  const remove = (p: PiProvider) =>
    run(async () => {
      setState(await api.removePiProvider(p.id))
      setNotice(tset("pi.removed", { provider: p.label }))
    })

  const setDefault = (provider: string, model: string) =>
    run(async () => {
      setState(await api.setPiDefault(provider, model))
    })

  const apply = () =>
    run(async () => {
      const r = await api.applyPiProviders()
      if (!r.restarting) {
        await load()
        return
      }
      setRestarting(true)
      setNotice(tset("pi.restarting"))
      for (let i = 0; i < 30; i++) {
        await new Promise((ok) => setTimeout(ok, 2000))
        try {
          const s = await api.piProviders()
          if (!s.pending) {
            setState(s)
            setNotice(tset("pi.applied"))
            break
          }
        } catch {
          // the server is restarting
        }
      }
      setRestarting(false)
    })

  const defaultProvider = (s: PiProvidersState) => s.providers.find((p) => p.id === s.default.provider)

  return (
    <Show when={!absent()}>
      <Box tag="fieldset" class="settings-fieldset" data-pi-providers>
        <Text tag="legend" class="settings-card-title">{tset("pi.title")}</Text>
        <Show when={error()}>
          <Text class="form-error" role="alert" data-pi-error>{error()}</Text>
        </Show>
        <Show when={notice()}>
          <Text class="settings-notice" role="status">{notice()}</Text>
        </Show>
        <Show when={state()}>
          {(s) => (
            <>
              <Text class="settings-card-sub">{tset("pi.lead")}</Text>
              <Show when={s().policy.reason}>{(r) => <Text class="settings-card-sub" data-pi-policy>{r()}</Text>}</Show>
              <Show when={!s().editable}>
                <Text class="settings-card-sub" data-pi-readonly>{s().reason ?? tset("pi.readonly")}</Text>
              </Show>
              <Show when={s().pending}>
                <Box class="settings-card" data-pi-pending>
                  <Text class="settings-card-sub">{tset("pi.pending")}</Text>
                  <Box class="settings-actions">
                    <Button class="btn" type="button" disabled={busy() || restarting()} data-pi-apply onClick={() => void apply()}>
                      {tset("pi.apply")}
                    </Button>
                  </Box>
                </Box>
              </Show>
              <For each={s().providers}>
                {(p) => (
                  <Box class="settings-card" data-pi-provider={p.id}>
                    <Text class="settings-card-title">{p.label}</Text>
                    <Text class="settings-card-sub mono">{p.baseUrl}</Text>
                    <Text class="settings-card-sub" data-pi-key={p.keySet ? "set" : "missing"}>
                      {p.keySet ? tset("pi.keySet") : tset("pi.keyMissing")}
                      {" · "}
                      {tset("pi.modelsCount", { n: p.models.length })}
                    </Text>
                    <Show when={p.blocked}>{(b) => <Text class="form-error" role="alert" data-pi-blocked>{b()}</Text>}</Show>
                    <Label class="settings-check">
                      <Radio
                        name="pi-default-provider"
                        value={p.id}
                        checked={s().default.provider === p.id}
                        disabled={busy() || !s().editable}
                        onChange={() => void setDefault(p.id, p.models[0]?.id ?? "")}
                      />
                      <Text tag="span">{tset("pi.default")}</Text>
                    </Label>
                    <Box class="settings-actions">
                      <Button class="btn ghost" type="button" disabled={busy() || !s().editable} data-pi-edit={p.id} onClick={() => { setForm(editForm(s(), p)); setTested(null) }}>
                        {tset("pi.edit")}
                      </Button>
                      <Button class="btn ghost" type="button" disabled={busy() || !s().editable || s().providers.length < 2} data-pi-remove={p.id} onClick={() => void remove(p)}>
                        {tset("pi.remove")}
                      </Button>
                    </Box>
                  </Box>
                )}
              </For>
              <Show when={defaultProvider(s())}>
                {(d) => (
                  <Label class="settings-field">
                    <Text tag="span" class="settings-card-title">{tset("pi.defaultModel")}</Text>
                    <Select class="input" value={s().default.model} disabled={busy() || !s().editable} data-pi-default-model onChange={(e) => void setDefault(d().id, e.currentTarget.value)}>
                      <For each={d().models}>{(m) => <SelectOption value={m.id}>{m.label || m.id}</SelectOption>}</For>
                    </Select>
                  </Label>
                )}
              </Show>
              <Show when={s().editable && !form()}>
                <Box class="settings-actions">
                  <Button class="btn" type="button" disabled={busy()} data-pi-add onClick={() => { setForm(newForm(s())); setTested(null) }}>
                    {tset("pi.add")}
                  </Button>
                </Box>
              </Show>
              <Show when={form()}>
                {(f) => (
                  <Box class="settings-card" data-pi-form>
                    <Label class="settings-field">
                      <Text tag="span" class="settings-card-title">{tset("pi.preset")}</Text>
                      <Select class="input" value={f().preset} disabled={busy() || !!f().id} data-pi-preset options={presetOptions(s())} onChange={(e) => choosePreset(s(), e.currentTarget.value)} />
                    </Label>
                    <For each={s().presets.filter((p) => !p.allowed)}>
                      {(p) => <Text class="settings-card-sub" data-pi-refused={p.id}>{tset("pi.refused", { provider: p.label, reason: p.reason ?? "" })}</Text>}
                    </For>
                    <Label class="settings-field">
                      <Text tag="span" class="settings-card-title">{tset("pi.label")}</Text>
                      <Input class="input" value={f().label} disabled={busy()} data-pi-label onInput={(e) => patch({ label: e.currentTarget.value })} />
                    </Label>
                    <Show when={isCustom(f())}>
                      <Label class="settings-field">
                        <Text tag="span" class="settings-card-title">{tset("pi.baseUrl")}</Text>
                        <Input class="input mono" value={f().baseUrl} placeholder={tset("pi.baseUrlPlaceholder")} spellcheck={false} autocomplete="off" disabled={busy()} data-pi-base onInput={(e) => { patch({ baseUrl: e.currentTarget.value }); setTested(null) }} />
                      </Label>
                      <Label class="settings-field">
                        <Text tag="span" class="settings-card-title">{tset("pi.jurisdiction")}</Text>
                        <Input class="input mono" value={f().jurisdiction} placeholder={s().policy.allowed?.join(", ") || tset("pi.jurisdictionPlaceholder")} spellcheck={false} autocomplete="off" disabled={busy()} data-pi-jurisdiction onInput={(e) => patch({ jurisdiction: e.currentTarget.value })} />
                      </Label>
                    </Show>
                    <Show when={f().preset === "gigachat"}>
                      <Label class="settings-field">
                        <Text tag="span" class="settings-card-title">{tset("pi.scope")}</Text>
                        <Select class="input" value={f().scope} disabled={busy()} data-pi-scope onChange={(e) => patch({ scope: e.currentTarget.value })}>
                          <For each={s().scopes}>{(sc) => <SelectOption value={sc}>{sc}</SelectOption>}</For>
                        </Select>
                      </Label>
                      <Text class="settings-card-sub">{tset("pi.gigachatCa")}</Text>
                    </Show>
                    <Label class="settings-field">
                      <Text tag="span" class="settings-card-title">{tset("pi.key")}</Text>
                      <Input
                        class="input mono"
                        type="password"
                        value={f().key}
                        placeholder={f().id && s().providers.find((p) => p.id === f().id)?.keySet ? tset("pi.keyKeep") : ""}
                        spellcheck={false}
                        autocomplete="off"
                        disabled={busy()}
                        data-pi-key-input
                        onInput={(e) => patch({ key: e.currentTarget.value })}
                      />
                    </Label>
                    <Text class="settings-card-sub">{tset("pi.keyNote", { name: presetOf(s(), f().preset)?.keyEnv || "VIBECHAT_<ID>_KEY" })}</Text>
                    <Box class="settings-actions">
                      <Button class="btn ghost" type="button" disabled={busy()} data-pi-test onClick={() => void test()}>
                        {tset("pi.test")}
                      </Button>
                    </Box>
                    <Show when={tested()}>
                      {(r) => (
                        <>
                          <Show when={!r().ok}>
                            <Text class="form-error" role="alert" data-pi-test-error={r().code ?? ""}>{r().error ?? tset("pi.testFailed")}</Text>
                          </Show>
                          <Show when={testEgressNeed(r())}>
                            {(n) => <EgressOffer need={n()} onAllowed={() => void test()} />}
                          </Show>
                          <Show when={r().ok}>
                            <Text class="settings-card-sub" data-pi-test-ok>{tset("pi.testOk", { n: r().models.length })}</Text>
                            <For each={r().models}>
                              {(m) => (
                                <Label class="settings-check">
                                  <Checkbox
                                    checked={f().picks.some((p) => p.upstream === m.id)}
                                    disabled={busy()}
                                    data-pi-model={m.id}
                                    onChange={(e) => patch({ picks: togglePick(f().picks, m, e.currentTarget.checked) })}
                                  />
                                  <Text tag="span">{m.id}</Text>
                                </Label>
                              )}
                            </For>
                          </Show>
                        </>
                      )}
                    </Show>
                    <Show when={!tested() && f().picks.length > 0}>
                      <Text class="settings-card-sub">{tset("pi.picksKept", { n: f().picks.length })}</Text>
                    </Show>
                    <Label class="settings-check">
                      <Checkbox checked={f().makeDefault} disabled={busy()} data-pi-make-default onChange={(e) => patch({ makeDefault: e.currentTarget.checked })} />
                      <Text tag="span">{tset("pi.makeDefault")}</Text>
                    </Label>
                    <Box class="settings-actions">
                      <Button class="btn" type="button" disabled={busy() || f().picks.length === 0} data-pi-save onClick={() => void save(s())}>
                        {tset("pi.save")}
                      </Button>
                      <Button class="btn ghost" type="button" disabled={busy()} data-pi-cancel onClick={() => { setForm(null); setTested(null) }}>
                        {tset("pi.cancel")}
                      </Button>
                    </Box>
                  </Box>
                )}
              </Show>
            </>
          )}
        </Show>
      </Box>
    </Show>
  )
}
