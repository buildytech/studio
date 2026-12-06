import { For, Show, createEffect, createMemo, createResource, createSignal, on, type JSX } from "solid-js"
import type { HarnessEntry, HarnessLevel, HarnessPlan, HarnessRule, HarnessUse } from "@buildy/agent-contract"
import { useHost } from "../host/context"
import { MarkdownDocEditor } from "../editor/markdown/MarkdownDocEditor"
import { Box, Button, Checkbox, Form, Input, Label, Select, SelectOption, Text } from "../primitives"
import { tharn, type HarnessKey } from "../i18n/harness"
import {
  displayName,
  entryKey,
  groupByLevel,
  newFileContent,
  parseGlobsInput,
  parseRule,
  missingNetworkPlaceholder,
  ruleMode,
  useNoteKey,
  withRule,
} from "./harness-model"
import "./harness.css"

export type HarnessViewProps = {
  projectId: string
  /** Bump to reload the list (the panel toolbar's Refresh). */
  refreshTick?: number
}

const MOVABLE: HarnessLevel[] = ["repo", "private", "system"]

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

function levelKey(id: string, suffix = ""): HarnessKey {
  return `level.${id}${suffix}` as HarnessKey
}

/**
 * The Harness section: the files that shape the agent (left, by level), the document (middle, the shared Markdown
 * editor), and what the selected file is and how each runtime gets it (right). The host owns the levels, the git side
 * and the runtime mapping; this screen only reads and writes through the seam.
 */
export function HarnessView(props: HarnessViewProps): JSX.Element {
  const host = useHost()
  const [listing, { refetch }] = createResource(
    () => [props.projectId, props.refreshTick ?? 0] as const,
    ([id]) => host.harness(id),
  )
  const [selected, setSelected] = createSignal<{ path: string; level: HarnessLevel } | null>(null)
  const [draft, setDraft] = createSignal("")
  const [original, setOriginal] = createSignal("")
  const [isNew, setIsNew] = createSignal(false)
  const [loadingFile, setLoadingFile] = createSignal(false)
  const [saving, setSaving] = createSignal(false)
  const [moving, setMoving] = createSignal(false)
  const [confirmDelete, setConfirmDelete] = createSignal(false)
  const [notice, setNotice] = createSignal("")
  const [error, setError] = createSignal("")
  const [newPath, setNewPath] = createSignal("")
  const [newLevel, setNewLevel] = createSignal<HarnessLevel>("repo")
  const [planRuntime, setPlanRuntime] = createSignal("pi")
  const [plan, setPlan] = createSignal<HarnessPlan | null>(null)

  const dirty = () => isNew() || draft() !== original()
  const groups = createMemo(() => {
    const l = listing()
    return l ? groupByLevel(l.levels, l.files) : []
  })
  const entry = createMemo<HarnessEntry | null>(() => {
    const s = selected()
    if (!s) return null
    return listing()?.files.find((f) => f.path === s.path && f.level === s.level) ?? null
  })
  const kind = () => entry()?.kind ?? null
  const rule = createMemo(() => (kind() === "rule" ? parseRule(draft()) : null))

  createEffect(on(() => props.projectId, () => {
    setSelected(null)
    setDraft("")
    setOriginal("")
    setPlan(null)
  }))

  const confirmDiscard = () => !dirty() || window.confirm(tharn("meta.unsavedSwitch"))

  async function open(e: Pick<HarnessEntry, "path" | "level">): Promise<void> {
    if (!confirmDiscard()) return
    setSelected({ path: e.path, level: e.level })
    setIsNew(false)
    setNotice("")
    setError("")
    setConfirmDelete(false)
    setLoadingFile(true)
    try {
      const f = await host.readHarnessFile(props.projectId, e.path, e.level)
      setDraft(f.content)
      setOriginal(f.content)
    } catch (err) {
      setError(errText(err))
      setDraft("")
      setOriginal("")
    } finally {
      setLoadingFile(false)
    }
  }

  async function save(): Promise<void> {
    const s = selected()
    if (!s || saving()) return
    setSaving(true)
    setError("")
    setNotice("")
    try {
      const res = await host.writeHarnessFile(props.projectId, s.path, s.level, draft())
      setOriginal(draft())
      setIsNew(false)
      setNotice(res.commit ? tharn("meta.committed", { commit: res.commit }) : tharn("meta.saved"))
      await refetch()
      setPlan(null)
    } catch (err) {
      setError(errText(err))
    } finally {
      setSaving(false)
    }
  }

  async function move(to: HarnessLevel): Promise<void> {
    const s = selected()
    if (!s || s.level === to || moving()) return
    if (dirty() && !confirmDiscard()) return
    setMoving(true)
    setError("")
    setNotice("")
    try {
      const res = await host.moveHarnessFile(props.projectId, s.path, s.level, to)
      setSelected({ path: s.path, level: to })
      setDraft(original())
      setNotice(res.commit ? tharn("meta.committed", { commit: res.commit }) : tharn("meta.saved"))
      await refetch()
      setPlan(null)
    } catch (err) {
      setError(errText(err))
    } finally {
      setMoving(false)
    }
  }

  async function remove(): Promise<void> {
    const s = selected()
    if (!s) return
    if (!confirmDelete()) {
      setConfirmDelete(true)
      return
    }
    setConfirmDelete(false)
    setError("")
    try {
      await host.deleteHarnessFile(props.projectId, s.path, s.level)
      const back = kind() === "notes"
      await refetch()
      setPlan(null)
      if (back) {
        setOriginal("")
        await open(s)
      } else {
        setSelected(null)
        setDraft("")
        setOriginal("")
      }
    } catch (err) {
      setError(errText(err))
    }
  }

  function create(ev: Event): void {
    ev.preventDefault()
    const p = newPath().trim()
    if (!p || !confirmDiscard()) return
    if (listing()?.files.some((f) => f.path === p && f.level === newLevel())) {
      setError(tharn("new.exists"))
      return
    }
    setSelected({ path: p, level: newLevel() })
    const body = newFileContent(p)
    setDraft(body)
    setOriginal(body)
    setIsNew(true)
    setNotice("")
    setError("")
    setNewPath("")
  }

  function setRule(patch: Partial<HarnessRule>): void {
    const r = rule()
    if (!r) return
    setDraft(withRule(draft(), { description: r.description, globs: r.globs, alwaysApply: r.alwaysApply, ...patch }))
  }

  async function showPlan(): Promise<void> {
    try {
      setPlan(await host.harnessPlan(props.projectId, planRuntime()))
    } catch (err) {
      setError(errText(err))
    }
  }

  const useLine = (u: HarnessUse) => {
    const parts = [tharn(`mode.${u.mode}` as HarnessKey)]
    if (u.skill) parts.push(tharn("link.skill", { name: u.skill }))
    if (u.path) parts.push(tharn("link.path", { path: u.path }))
    return parts.join("; ")
  }

  return (
    <Box class="harness">
      <Box class="harness-list" aria-label={tharn("title")}>
        <Text tag="p" class="harness-lead">{tharn("lead")}</Text>
        <Show when={listing.error}>
          <Text class="form-error">{tharn("error.load", { error: errText(listing.error) })}</Text>
        </Show>
        <Show when={listing.loading && !listing()}>
          <Text class="pane-empty compact">{tharn("loading")}</Text>
        </Show>
        <For each={groups()}>
          {(g) => (
            <Box class="harness-group" classList={{ "is-unavailable": !g.level.available }}>
              <Box class="harness-group-head" title={tharn(levelKey(g.level.id, ".help"))}>
                <Text tag="span" class="harness-group-name">{tharn(levelKey(g.level.id))}</Text>
                <Show when={!g.level.available}>
                  <Text tag="span" class="harness-badge">{tharn("level.unavailable")}</Text>
                </Show>
              </Box>
              <Show when={g.files.length > 0} fallback={<Text class="harness-group-empty">{tharn("level.empty")}</Text>}>
                <Box tag="ul" class="harness-files">
                  <For each={g.files}>
                    {(f) => (
                      <Box tag="li">
                        <Button
                          type="button"
                          class="harness-file"
                          classList={{ selected: selected() !== null && entryKey(selected()!) === entryKey(f) }}
                          title={f.path}
                          onClick={() => void open(f)}
                        >
                          <Text tag="span" class="harness-file-name">{displayName(f)}</Text>
                          <Text tag="span" class="harness-file-kind">{tharn(`kind.${f.kind}` as HarnessKey)}</Text>
                        </Button>
                      </Box>
                    )}
                  </For>
                </Box>
              </Show>
            </Box>
          )}
        </For>
        <Form class="harness-new" onSubmit={create}>
          <Label class="harness-field">
            <Text tag="span">{tharn("new.title")}</Text>
            <Input
              class="input"
              value={newPath()}
              placeholder={tharn("new.path")}
              title={tharn("new.pathHint")}
              onInput={(e) => setNewPath(e.currentTarget.value)}
            />
          </Label>
          <Box class="harness-new-row">
            <Select
              class="input"
              aria-label={tharn("new.level")}
              value={newLevel()}
              onChange={(e) => setNewLevel(e.currentTarget.value as HarnessLevel)}
            >
              <For each={(listing()?.levels ?? []).filter((l) => l.available)}>
                {(l) => <SelectOption value={l.id}>{tharn(levelKey(l.id))}</SelectOption>}
              </For>
            </Select>
            <Button type="submit" class="btn ghost compact" disabled={!newPath().trim()}>
              {tharn("new.create")}
            </Button>
          </Box>
          <Text class="harness-hint">{tharn("new.pathHint")}</Text>
        </Form>
      </Box>

      <Box class="harness-doc">
        <Show when={selected()} fallback={<Box class="pane-empty">{tharn("empty.pick")}</Box>}>
          {(s) => (
            <MarkdownDocEditor
              path={s().path}
              value={draft()}
              dirty={dirty()}
              saving={saving()}
              disabled={loadingFile()}
              onChange={setDraft}
              onSave={() => void save()}
              toolbar={<Text tag="span" class="harness-badge">{tharn(levelKey(s().level))}</Text>}
            />
          )}
        </Show>
      </Box>

      <Box class="harness-meta">
        <Show when={error()}>
          <Text class="form-error">{error()}</Text>
        </Show>
        <Show when={notice()}>
          <Text class="form-notice">{notice()}</Text>
        </Show>
        <Show when={selected()}>
          {(s) => (
            <>
              <Box class="harness-section">
                <Text tag="h3" class="harness-section-title">{tharn("meta.file")}</Text>
                <Text class="harness-path">{s().path}</Text>
                <Show when={kind()}>
                  {(k) => (
                    <Text class="harness-hint">
                      {tharn(`kind.${k()}` as HarnessKey)} · {tharn("meta.size", { bytes: entry()?.bytes ?? draft().length })}
                    </Text>
                  )}
                </Show>
                <Show when={entry()?.default}>
                  <Text class="harness-hint">{tharn("meta.default")}</Text>
                </Show>
                <Show when={kind() === "notes"}>
                  <Text class="harness-hint">{tharn("meta.placeholders", { toolchain: "{{toolchain}}", seed: "{{seed-data}}", network: "{{network}}" })}</Text>
                  <Show when={missingNetworkPlaceholder(draft())}>
                    <Text class="form-error">{tharn("meta.networkMissing", { network: "{{network}}" })}</Text>
                  </Show>
                </Show>
              </Box>

              <Box class="harness-section">
                <Text tag="h3" class="harness-section-title">{tharn("meta.level")}</Text>
                <Box class="harness-levels" role="group" aria-label={tharn("meta.level")}>
                  <For each={MOVABLE}>
                    {(l) => (
                      <Button
                        type="button"
                        class="btn ghost compact"
                        classList={{ active: s().level === l }}
                        aria-pressed={s().level === l}
                        disabled={isNew() || moving() || kind() === "notes" || entry()?.default === true}
                        title={tharn(levelKey(l, ".help"))}
                        onClick={() => void move(l)}
                      >
                        {tharn(levelKey(l))}
                      </Button>
                    )}
                  </For>
                </Box>
                <Text class="harness-hint">{tharn(levelKey(s().level, ".help"))}</Text>
              </Box>

              <Show when={rule()}>
                {(r) => (
                  <Box class="harness-section">
                    <Text tag="h3" class="harness-section-title">{tharn("rule.title")}</Text>
                    <Label class="harness-field">
                      <Text tag="span">{tharn("rule.description")}</Text>
                      <Input class="input" value={r().description} onInput={(e) => setRule({ description: e.currentTarget.value })} />
                    </Label>
                    <Label class="harness-field">
                      <Text tag="span">{tharn("rule.globs")}</Text>
                      <Input
                        class="input"
                        value={r().globs.join(", ")}
                        placeholder={tharn("rule.globsHint")}
                        onChange={(e) => setRule({ globs: parseGlobsInput(e.currentTarget.value) })}
                      />
                    </Label>
                    <Label class="harness-check">
                      <Checkbox checked={r().alwaysApply} onChange={(e) => setRule({ alwaysApply: e.currentTarget.checked })} />
                      <Text tag="span">{tharn("rule.alwaysApply")}</Text>
                    </Label>
                    <Text class="harness-hint">{tharn(`rule.mode.${ruleMode(r())}` as HarnessKey)}</Text>
                  </Box>
                )}
              </Show>

              <Show when={kind() === "skill" && entry()?.skill}>
                {(sk) => (
                  <Box class="harness-section">
                    <Text tag="h3" class="harness-section-title">{tharn("skill.title")}</Text>
                    <Text class="harness-hint">{tharn("skill.name")}: {sk().name}</Text>
                    <Text class="harness-hint">{tharn("skill.description")}: {sk().description}</Text>
                  </Box>
                )}
              </Show>

              <Show when={(entry()?.uses ?? []).length > 0}>
                <Box class="harness-section">
                  <Text tag="h3" class="harness-section-title">{tharn("runtimes.title")}</Text>
                  <Box tag="ul" class="harness-uses">
                    <For each={entry()?.uses ?? []}>
                      {(u) => (
                        <Box tag="li" class="harness-use" data-mode={u.mode}>
                          <Text tag="span" class="harness-use-runtime">{tharn(`runtime.${u.runtime}` as HarnessKey)}</Text>
                          <Text tag="span">{useLine(u)}</Text>
                          <Show when={u.note}>
                            {(n) => <Text tag="span" class="harness-hint">{useNoteKey(n()) ? tharn(useNoteKey(n())!) : n()}</Text>}
                          </Show>
                        </Box>
                      )}
                    </For>
                  </Box>
                </Box>
              </Show>

              <Show when={!isNew()}>
                <Box class="harness-section harness-actions">
                  <Button type="button" class="btn danger compact" disabled={entry()?.default === true} onClick={() => void remove()}>
                    {confirmDelete() ? tharn("meta.deleteConfirm") : kind() === "notes" ? tharn("meta.reset") : tharn("meta.delete")}
                  </Button>
                </Box>
              </Show>
            </>
          )}
        </Show>

        <Box class="harness-section">
          <Text tag="h3" class="harness-section-title">{tharn("plan.title")}</Text>
          <Box class="harness-new-row">
            <Select class="input" aria-label={tharn("plan.title")} value={planRuntime()} onChange={(e) => setPlanRuntime(e.currentTarget.value)}>
              <For each={listing()?.runtimes ?? []}>
                {(rt) => <SelectOption value={rt}>{tharn(`runtime.${rt}` as HarnessKey)}</SelectOption>}
              </For>
            </Select>
            <Button type="button" class="btn ghost compact" onClick={() => void showPlan()}>
              {tharn("plan.show")}
            </Button>
          </Box>
          <Show when={plan()}>
            {(pl) => (
              <Box class="harness-plan">
                <Show when={pl().prefix.trim()}>
                  <Text class="harness-hint">{tharn("plan.prefix")}</Text>
                  <Text tag="pre" class="harness-pre">{pl().prefix}</Text>
                </Show>
                <Show when={pl().runtime === "cursor-sdk"}>
                  <Text class="harness-hint">{tharn("plan.system.cursor")}</Text>
                </Show>
                <Show when={pl().systemAppend.trim()}>
                  <Text class="harness-hint">{tharn("plan.system")}</Text>
                  <Text tag="pre" class="harness-pre">{pl().systemAppend}</Text>
                </Show>
                <Show when={pl().skills.length > 0}>
                  <Text class="harness-hint">{tharn("plan.skills")}</Text>
                  <Box tag="ul" class="harness-uses">
                    <For each={pl().skills}>
                      {(sk) => (
                        <Box tag="li" class="harness-use">
                          <Text tag="span" class="harness-use-runtime">{sk.name}</Text>
                          <Text tag="span">{sk.description}</Text>
                        </Box>
                      )}
                    </For>
                  </Box>
                </Show>
                <Show when={!pl().prefix.trim() && !pl().systemAppend.trim() && pl().skills.length === 0}>
                  <Text class="harness-hint">{tharn("plan.empty")}</Text>
                </Show>
              </Box>
            )}
          </Show>
        </Box>
      </Box>
    </Box>
  )
}
