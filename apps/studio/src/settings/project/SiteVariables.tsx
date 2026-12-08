import { For, Show, createSignal, onCleanup, type JSX } from "solid-js"
import type { SiteVariable, SiteVariableGroup, SiteVariableInput, SiteVariableType, SiteVariablesInfo } from "../../host/types"
import { api } from "../../api"
import { t } from "../../i18n"
import { tset, type SettingsKey } from "../../i18n/settings"
import { Box, Button, Disclosure, Input, Label, Select, SelectOption, Summary, Text, Textarea } from "../../primitives"

const GROUPS: SiteVariableGroup[] = ["contacts", "legal", "requisites", "seo", "other"]
const TYPES: SiteVariableType[] = ["text", "multiline", "email", "phone", "url", "date"]
const INPUT_TYPE: Record<SiteVariableType, "text" | "email" | "tel" | "url"> = { text: "text", multiline: "text", email: "email", phone: "tel", url: "url", date: "text" }

/** A place as the owner reads it: a file path, or a record by its title ("db:<id>/<field>:line"). */
export function placeLabel(place: string, entries: SiteVariablesInfo["entries"]): string {
  if (!place.startsWith("db:")) return place
  const rest = place.slice(3)
  const slash = rest.indexOf("/")
  const id = slash < 0 ? rest : rest.slice(0, slash)
  const field = slash < 0 ? "" : rest.slice(slash + 1)
  const e = entries[id]
  return e ? `${e.kind} "${e.title}" (/${e.slug}) ${field}` : `${id} ${field}`
}

/** The edits not yet saved: only the fields that differ from the host's answer. */
export function changedValues(vars: SiteVariable[], draft: Record<string, SiteVariableInput>): Record<string, SiteVariableInput> {
  const out: Record<string, SiteVariableInput> = {}
  for (const v of vars) {
    const d = draft[v.name]
    if (!d) continue
    const c: SiteVariableInput = {}
    if (d.value !== undefined && d.value !== v.value) c.value = d.value
    if (d.source !== undefined && d.source !== (v.source ?? "")) c.source = d.source
    if (d.type !== undefined && d.type !== v.type) c.type = d.type
    if (Object.keys(c).length > 0) out[v.name] = c
  }
  return out
}

/**
 * Project settings > Site variables (the host's ADR 0022): the [[NAME]] inserts of the project's files and records,
 * grouped, one field per key with its type, status and uses; Save writes macros.json, Apply writes the values into the
 * texts in one commit. Publish waits while one is left.
 */
export default function SiteVariables(props: { projectId: string }): JSX.Element {
  const [info, setInfo] = createSignal<SiteVariablesInfo | null>(null)
  const [draft, setDraft] = createSignal<Record<string, SiteVariableInput>>({})
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal("")
  const [notice, setNotice] = createSignal("")
  const [conflicts, setConflicts] = createSignal<string[]>([])
  let disposed = false
  onCleanup(() => {
    disposed = true
  })
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e))
  const load = async () => {
    try {
      const v = await api.siteVariables(props.projectId)
      if (!disposed) setInfo(v)
    } catch (e) {
      if (!disposed) fail(e)
    }
  }
  void load()

  const field = (name: string) => draft()[name] ?? {}
  const edit = (name: string, patch: SiteVariableInput) => setDraft({ ...draft(), [name]: { ...field(name), ...patch } })
  const valueOf = (v: SiteVariable) => field(v.name).value ?? v.value
  const sourceOf = (v: SiteVariable) => field(v.name).source ?? v.source ?? ""
  const typeOf = (v: SiteVariable): SiteVariableType => (field(v.name).type || v.type) as SiteVariableType
  const pending = () => Object.keys(changedValues(info()?.variables ?? [], draft())).length
  const inGroup = (g: SiteVariableGroup) => (info()?.variables ?? []).filter((v) => v.group === g)

  const save = async () => {
    const values = changedValues(info()?.variables ?? [], draft())
    if (Object.keys(values).length === 0 || busy()) return
    setBusy(true)
    setError("")
    setNotice("")
    try {
      const v = await api.saveSiteVariables(props.projectId, values)
      setInfo(v)
      setDraft({})
      setNotice(tset("variables.saved", { file: v.file }))
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }
  const apply = async () => {
    if (busy()) return
    setBusy(true)
    setError("")
    setNotice("")
    setConflicts([])
    try {
      const v = await api.applySiteVariables(props.projectId)
      setInfo(v)
      const a = v.apply
      if (a) {
        setConflicts(a.conflicts.map((c) => tset("variables.conflict", { name: c.name, place: placeLabel(c.place, v.entries), reason: c.reason })))
        if (!a.commit && a.files.length === 0 && a.records.length === 0) setNotice(tset("variables.nothing"))
        else
          setNotice(
            tset("variables.applied", {
              filled: a.filled,
              reapplied: a.reapplied,
              files: a.files.length,
              records: a.records.length,
              commit: (a.commit ?? "").slice(0, 10),
            }),
          )
      }
    } catch (e) {
      fail(e)
      void load()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Box class="settings-cards">
      <Show when={error()}>
        <Text class="form-error settings-banner" role="alert" data-vars-error>{error()}</Text>
      </Show>
      <Show when={notice()}>
        <Text class="settings-notice" role="status" data-vars-notice>{notice()}</Text>
      </Show>
      <For each={conflicts()}>{(c) => <Text class="form-error" data-vars-conflict>{c}</Text>}</For>
      <Show when={info()} fallback={<Show when={!error()}><Text class="muted">{t("common.loading")}</Text></Show>}>
        {(i) => (
          <>
            <Box tag="section" class="settings-card" data-vars-summary>
              <Text class="settings-card-sub" data-vars-remaining>
                {i().remaining > 0 ? tset("variables.summary", { n: i().remaining }) : tset("variables.summaryDone")}
              </Text>
              <Show when={i().managed && !i().siteRunning}>
                <Text class="settings-card-sub" data-vars-site-stopped>{tset("variables.siteStopped")}</Text>
              </Show>
              <Show when={i().dbError && i().siteRunning}>
                <Text class="form-error">{i().dbError}</Text>
              </Show>
            </Box>
            <Show when={i().variables.length > 0} fallback={<Text class="settings-card-sub" data-vars-none>{tset("variables.none")}</Text>}>
              <For each={GROUPS.filter((g) => inGroup(g).length > 0)}>
                {(g) => (
                  <Box tag="section" class="settings-card" aria-labelledby={`vars-${g}`} data-vars-group={g}>
                    <Text tag="h2" id={`vars-${g}`} class="settings-card-title">{tset(`variables.group.${g}` as SettingsKey)}</Text>
                    <For each={inGroup(g)}>
                      {(v) => (
                        <Box class="settings-option" data-vars-key={v.name}>
                          <Box class="settings-actions">
                            <Text tag="span" class="settings-card-title mono">{`[[${v.name}]]`}</Text>
                            <Text tag="span" class="settings-card-sub" data-vars-status={v.status}>{tset(`variables.status.${v.status}` as SettingsKey)}</Text>
                            <Text tag="span" class="settings-card-sub" data-vars-count>
                              {v.count > 0 ? tset("variables.uses", { n: v.count }) : ""}
                              {v.appliedCount ? ` ${tset("variables.appliedUses", { n: v.appliedCount })}` : ""}
                            </Text>
                          </Box>
                          <Show when={v.needs && !valueOf(v)}>
                            <Text class="settings-card-sub">{tset("variables.needs", { needs: v.needs ?? "" })}</Text>
                          </Show>
                          <Label class="settings-field">
                            <Text tag="span" class="settings-card-sub">{tset("variables.value")}</Text>
                            <Show
                              when={typeOf(v) === "multiline"}
                              fallback={
                                <Input
                                  class="input"
                                  type={INPUT_TYPE[typeOf(v)]}
                                  value={valueOf(v)}
                                  placeholder={v.default ? tset("variables.default", { value: v.default }) : typeOf(v) === "date" ? tset("variables.datePlaceholder") : ""}
                                  autocomplete="off"
                                  disabled={busy()}
                                  data-vars-value={v.name}
                                  onInput={(e) => edit(v.name, { value: e.currentTarget.value })}
                                />
                              }
                            >
                              <Textarea class="input" rows={4} value={valueOf(v)} disabled={busy()} data-vars-value={v.name} onInput={(e) => edit(v.name, { value: e.currentTarget.value })} />
                            </Show>
                          </Label>
                          <Box class="settings-actions">
                            <Label class="settings-field">
                              <Text tag="span" class="settings-card-sub">{tset("variables.type")}</Text>
                              <Select class="input" value={typeOf(v)} disabled={busy()} data-vars-type={v.name} onChange={(e) => edit(v.name, { type: e.currentTarget.value as SiteVariableType })}>
                                <For each={TYPES}>{(ty) => <SelectOption value={ty}>{tset(`variables.type.${ty}` as SettingsKey)}</SelectOption>}</For>
                              </Select>
                            </Label>
                            <Label class="settings-field">
                              <Text tag="span" class="settings-card-sub">{tset("variables.source")}</Text>
                              <Input class="input" value={sourceOf(v)} autocomplete="off" disabled={busy()} data-vars-source={v.name} onInput={(e) => edit(v.name, { source: e.currentTarget.value })} />
                            </Label>
                          </Box>
                          <Show when={v.places.length > 0 || (v.appliedPlaces?.length ?? 0) > 0}>
                            <Disclosure class="settings-help">
                              <Summary class="settings-help-summary">{tset("variables.places")}</Summary>
                              <For each={[...v.places, ...(v.appliedPlaces ?? [])]}>
                                {(p) => <Text class="settings-card-sub mono" data-vars-place>{placeLabel(p, i().entries)}</Text>}
                              </For>
                            </Disclosure>
                          </Show>
                        </Box>
                      )}
                    </For>
                  </Box>
                )}
              </For>
              <Box tag="section" class="settings-card">
                <Text class="settings-card-sub">{tset("variables.applyLead", { file: i().file })}</Text>
                <Show when={pending() > 0}>
                  <Text class="settings-card-sub" data-vars-unsaved>{tset("variables.unsaved")}</Text>
                </Show>
                <Box class="settings-actions">
                  <Button class="btn" type="button" disabled={busy() || pending() === 0} data-vars-save onClick={() => void save()}>
                    {tset("variables.save")}
                  </Button>
                  <Button class="btn ghost" type="button" disabled={busy() || pending() > 0} data-vars-apply onClick={() => void apply()}>
                    {tset("variables.apply")}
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
