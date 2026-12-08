import { For, Show, createEffect, createMemo, createResource, createSignal, on, onCleanup, type JSX } from "solid-js"
import { Portal } from "solid-js/web"
import { A, useNavigate, useParams } from "@solidjs/router"
import { EditorY, bodyOfMarkdown } from "@ui8kit/editory-solid"
import type { LongreadLabels } from "editory"
import { api } from "../api"
import { ContentIcon } from "../app-icons/content-icons"
import { ApiError } from "../chat/banner"
import type { ContentDraft, ContentEntry, ContentKindField, ContentMedia, ContentRevision } from "../host/types"
import { t } from "../i18n"
import { tc, type ContentKey } from "../i18n/content"
import { ProjectMenu } from "../project-menu/ProjectMenu"
import { Box, Button, Checkbox, Image, Input, Label, Select, SelectOption, Text, Textarea } from "../primitives"
import {
  acceptSuggestions,
  agentPrompt,
  catchUp,
  coverOf,
  editorURL,
  fromEditorMarkdown,
  hrefOK,
  kindKey,
  kindsOf,
  metaFieldsOf,
  metaOf,
  metaValue,
  pickKind,
  sourceOf,
  takesMeta,
  suggestionsOf,
  toEditorMarkdown,
  type Doc,
  type Kind,
  type Suggestion,
} from "./model"
import "../vendor-ui/editory.css"
import "./content.css"

/**
 * The content editor of a managed project (ADR 0011): the articles on the left, the document in EditorY in the
 * middle, the built-in agent on the right. Everything goes through the site's own API (via the host), so a save here,
 * an MCP agent's and the site admin's are the same rows and the same revisions.
 */

const AUTOSAVE_MS = 2000
const POLL_MS = 30_000

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

function when(iso?: string): string {
  if (!iso) return ""
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString()
}

function sourceLabel(src: string): string {
  const key = `source.${src}` as ContentKey
  return ["api", "mcp", "studio", "agent", "admin"].includes(src) ? tc(key) : src
}

/** A kind's name: the Studio's own words for the starters' kinds, else the site's label. */
function kindLabel(k: Kind): string {
  return ["post", "page", "service", "case"].includes(k.id) ? tc(`kind.${k.id}` as ContentKey) : k.label
}

function statusLabel(s: string): string {
  return ["draft", "published", "archived", "scheduled", "trashed"].includes(s) ? tc(`status.${s}` as ContentKey) : s
}

const store = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k) ?? ""
    } catch {
      return ""
    }
  },
  set: (k: string, v: string) => {
    try {
      if (v) localStorage.setItem(k, v)
      else localStorage.removeItem(k)
    } catch {
      /* private mode */
    }
  },
}

const EDITOR_LABELS = [
  "toolbar",
  "paragraph",
  "heading2",
  "heading3",
  "bold",
  "italic",
  "strike",
  "quote",
  "bulletList",
  "orderedList",
  "codeBlock",
  "divider",
  "link",
  "linkURL",
  "linkText",
  "removeLink",
  "openLink",
  "invalidURL",
  "undo",
  "redo",
  "addBlock",
  "blockHelp",
  "commandSearch",
  "noCommands",
  "close",
  "cancel",
  "apply",
  "imageHelp",
  "editImage",
  "removeImage",
  "publicationHelp",
  "searchPreview",
  "emptyDescription",
  "unsupported",
  "openMarkdown",
  "outline",
  "emptyOutline",
  "duplicateBlock",
  "deleteBlock",
  "seoHeading",
  "description",
  "slug",
  "canonical",
  "ogTitle",
  "ogImage",
  "imageHeading",
  "imageUrl",
  "imageAlt",
  "imageTitle",
  "imageCaption",
  "imageCredit",
  "imageLayout",
  "layoutBox",
  "layoutContainer",
  "layoutFull",
  "insertImage",
  "updateImage",
  "moveBlockUp",
  "moveBlockDown",
  "dragBlock",
  "editorRegion",
  "placeholder",
] as const satisfies readonly (keyof LongreadLabels)[]

/** EditorY's own words from the content dictionary (editor.<key>). */
function editorLabels(): LongreadLabels {
  const out = {} as Record<string, string>
  for (const k of EDITOR_LABELS) out[k] = tc(`editor.${k}` as ContentKey)
  return out as LongreadLabels
}

/** A file as a data: URL (the site takes base64). */
function readFile(f: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(r.error ?? new Error("read"))
    r.readAsDataURL(f)
  })
}

export default function ContentPage(): JSX.Element {
  const params = useParams<{ id: string; entry?: string }>()
  const navigate = useNavigate()
  const [projects] = createResource(() => api.listProjects().catch(() => ({ projects: [] })))
  const project = () => projects()?.projects.find((p) => p.id === params.id)
  const base = () => `/p/${encodeURIComponent(params.id)}`

  // The site must run: its API is the editor's storage.
  const [site, setSite] = createSignal<"starting" | "ready" | "failed">("starting")
  const [siteError, setSiteError] = createSignal("")
  let alive = true
  onCleanup(() => {
    alive = false
  })
  const boot = async () => {
    setSite("starting")
    setSiteError("")
    await api.ensure(params.id).catch(() => undefined)
    for (let i = 0; i < 90 && alive; i++) {
      try {
        await api.contentEntries(params.id, { per_page: "1" })
        setSite("ready")
        return
      } catch (e) {
        if (!(e instanceof ApiError) || e.status !== 409 || !/not running/i.test(e.message)) {
          setSiteError(errText(e))
          setSite("failed")
          return
        }
      }
      await new Promise((r) => setTimeout(r, 2000))
    }
    setSiteError(tc("site.starting"))
    setSite("failed")
  }
  void boot()

  // The kinds of the site's manifest; the list shows one kind at a time (the last one chosen in this project, else the
  // first kind with entries).
  const [picked] = createResource(
    () => (site() === "ready" ? params.id : false),
    async (id) => {
      const ks = kindsOf(await api.contentManifest(id).catch(() => null))
      const counts = await Promise.all(ks.map((k) => api.contentEntries(id, { kind: k.id, per_page: "1" }).then((r) => r.total ?? 0).catch(() => 0)))
      return { kinds: ks, first: pickKind(ks, counts, store.get(kindKey(id))) }
    },
  )
  const kinds = () => picked()?.kinds
  const [kind, setKind] = createSignal("")
  // After the options exist (a user effect runs after the render), so the native select shows the choice.
  createEffect(on(picked, (p) => {
    if (p && !kind()) setKind(p.first)
  }))
  const chooseKind = (k: string) => {
    setKind(k)
    store.set(kindKey(params.id), k)
  }
  const kindOf = (id: string | undefined) => (kinds() ?? []).find((k) => k.id === id)

  const [q, setQ] = createSignal("")
  const [listTick, setListTick] = createSignal(0)
  const [list] = createResource(
    () => (site() === "ready" && kind() ? { kind: kind(), q: q(), tick: listTick() } : false),
    (k) => api.contentEntries(params.id, { kind: k.kind, per_page: "100", q: k.q }).then((r) => r.data),
  )
  const refreshList = () => setListTick((n) => n + 1)

  const [creating, setCreating] = createSignal(false)
  const create = async () => {
    setCreating(true)
    try {
      const e = await api.createContentEntry(params.id, { kind: kind() || "post", title: tc("list.untitled"), status: "draft", content: "" })
      refreshList()
      navigate(`${base()}/content/${e.id}`)
    } catch (e) {
      setSiteError(errText(e))
    } finally {
      setCreating(false)
    }
  }

  return (
    <Box class="content-screen" data-content-page>
      <Box tag="header" class="settings-top">
        <Box class="brand-lockup">
          <A href="/" class="brand">{t("brand.name")}</A>
          <Text tag="span" class="brand-tag">{tc("page.title")}{project() ? ` · ${project()!.name}` : ""}</Text>
        </Box>
        <Box class="settings-top-right">
          <ProjectMenu project={project() ? { id: project()!.id, name: project()!.name } : undefined} />
          <A class="btn ghost settings-back" href={base()}>
            <ContentIcon name="arrow-left" size={14} />
            <Text tag="span">{tc("page.back")}</Text>
          </A>
        </Box>
      </Box>

      <Show
        when={site() === "ready"}
        fallback={
          <Box class="content-empty" role="status" data-content-site={site()}>
            <Show when={site() === "failed"} fallback={<><ContentIcon name="loader" class="spin" /><Text>{tc("site.starting")}</Text></>}>
              <Text class="form-error">{tc("site.failed", { error: siteError() })}</Text>
              <Button class="btn" type="button" onClick={() => void boot()}>{tc("site.retry")}</Button>
            </Show>
          </Box>
        }
      >
        <Box class="content-layout">
          <Box tag="aside" class="content-list" aria-label={tc("list.title")}>
            <Label class="content-kind">
              <Text tag="span" class="content-muted">{tc("list.kind")}</Text>
              <Select class="input" value={kind()} disabled={!kinds()} onChange={(e) => chooseKind(e.currentTarget.value)} data-content-kind
                options={(kinds() ?? []).map((k) => ({ value: k.id, label: kindLabel(k) }))} />
            </Label>
            <Box class="content-list-head">
              <Text tag="h2" class="content-list-title">{tc("list.title")}</Text>
              <Button class="btn primary" type="button" disabled={creating() || !kind()} onClick={() => void create()} data-content-new>
                <ContentIcon name="plus" size={14} />
                <Text tag="span">{tc("list.new")}</Text>
              </Button>
            </Box>
            <Input class="input" type="search" placeholder={tc("list.search")} aria-label={tc("list.search")} value={q()}
              onInput={(e) => setQ(e.currentTarget.value)} />
            <Show when={(list() ?? []).length > 0} fallback={<Show when={!list.loading}><Text class="content-muted">{tc("list.empty")}</Text></Show>}>
              <Box tag="ul" class="content-items">
                <For each={list()}>
                  {(e) => (
                    <Box tag="li">
                      <A class="content-item" href={`${base()}/content/${e.id}`} aria-current={params.entry === e.id ? "page" : undefined} data-content-item={e.id}>
                        <Text tag="span" class="content-item-title">{e.title || tc("list.untitled")}</Text>
                        <Text tag="span" class="content-item-meta">
                          <Text tag="span" class="content-status" data-status={e.status}>{statusLabel(e.status)}</Text>
                          {" "}{tc("list.updated", { when: when(e.updated_at) })}
                        </Text>
                      </A>
                    </Box>
                  )}
                </For>
              </Box>
            </Show>
          </Box>

          <Show when={params.entry} keyed fallback={<Box class="content-empty"><Text class="content-muted">{tc("doc.choose")}</Text></Box>}>
            {(entryId) => (
              <ArticleEditor projectId={params.id} entryId={entryId} kindOf={kindOf} onListChanged={refreshList}
                onDeleted={() => { refreshList(); navigate(`${base()}/content`) }} />
            )}
          </Show>
        </Box>
      </Show>
    </Box>
  )
}

type SaveState = "saved" | "saving" | "dirty" | "failed"

function ArticleEditor(props: {
  projectId: string
  entryId: string
  kindOf: (id: string | undefined) => Kind | undefined
  onListChanged: () => void
  onDeleted: () => void
}): JSX.Element {
  const mediaBase = api.contentMediaBase(props.projectId)
  const visitKey = `buildy.content.visit.${props.projectId}.${props.entryId}`
  const lastVisit = store.get(visitKey)
  store.set(visitKey, new Date().toISOString())

  const [entry, setEntry] = createSignal<ContentEntry | null>(null)
  const [doc, setDoc] = createSignal<Doc>({ title: "", excerpt: "", cover: "", content: "" })
  const [editorMd, setEditorMd] = createSignal("")
  const [loadError, setLoadError] = createSignal("")
  const [save, setSave] = createSignal<SaveState>("saved")
  const [saveError, setSaveError] = createSignal("")
  const [mode, setMode] = createSignal<"editing" | "viewing">("editing")
  const [remote, setRemote] = createSignal<{ entry: ContentEntry; source: string } | null>(null)
  const [notice, setNotice] = createSignal("")
  const [panel, setPanel] = createSignal<"" | "history" | "catchup" | "cover" | "insert" | "delete">("")
  const [revisions, setRevisions] = createSignal<ContentRevision[] | null>(null)
  // The entry's kind (from the manifest): which metadata keys it takes, the cover among them.
  const kindDef = () => props.kindOf(entry()?.kind)
  const hasCover = () => takesMeta(kindDef(), "cover_image")
  const metaFields = () => metaFieldsOf(kindDef())
  const [meta, setMeta] = createSignal<Record<string, unknown>>({})
  let metaDirty = new Set<string>()
  let insert: ((s: string) => void) | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let saving: Promise<void> | null = null

  createEffect(on(() => doc().title, () => queueMicrotask(() => growTitle(document.querySelector<HTMLTextAreaElement>("textarea[data-content-title]")))))
  const docOf = (e: ContentEntry): Doc => ({ title: e.title ?? "", excerpt: e.excerpt ?? "", cover: coverOf(e), content: e.content ?? "" })
  const show = (e: ContentEntry) => {
    setEntry(e)
    const d = docOf(e)
    setDoc(d)
    setEditorMd(toEditorMarkdown(d.content, mediaBase))
    setMeta(metaOf(e, metaFieldsOf(props.kindOf(e.kind))))
    metaDirty = new Set()
    setSave("saved")
  }

  const load = async () => {
    try {
      show(await api.contentEntry(props.projectId, props.entryId))
      setLoadError("")
    } catch (e) {
      setLoadError(errText(e))
    }
  }
  void load()

  const latestSource = async (): Promise<string> => {
    try {
      const r = await api.contentRevisions(props.projectId, props.entryId)
      setRevisions(r.data)
      return r.data[0] ? sourceOf(r.data[0]) : "api"
    } catch {
      return "api"
    }
  }

  /** Saves the document (or the given one): last write wins, every save is a revision. */
  const persist = async (d = doc(), source: "studio" | "agent" = "studio", extra: { status?: string } = {}): Promise<void> => {
    clearTimeout(timer)
    if (saving) await saving
    const run = (async () => {
      setSave("saving")
      setSaveError("")
      // Only the metadata keys the kind takes: the cover, and the fields changed since the last save.
      const sent = metaDirty
      metaDirty = new Set()
      const metadata: Record<string, { value: unknown }> = {}
      if (hasCover()) metadata.cover_image = { value: d.cover }
      for (const f of metaFields()) if (sent.has(f.id)) metadata[f.id] = { value: metaValue(f.type, meta()[f.id]) }
      try {
        const e = await api.saveContentEntry(props.projectId, props.entryId, {
          title: d.title, excerpt: d.excerpt, content: d.content, ...(Object.keys(metadata).length ? { metadata } : {}), version: entry()?.version, ...extra,
        }, source)
        setEntry(e)
        setRemote(null)
        const same = JSON.stringify(doc()) === JSON.stringify(d)
        setSave(same ? "saved" : "dirty")
        if (!same) schedule()
        props.onListChanged()
      } catch (e) {
        for (const k of sent) metaDirty.add(k)
        setSave("failed")
        setSaveError(errText(e))
      }
    })()
    saving = run
    await run
    saving = null
  }
  const schedule = () => {
    clearTimeout(timer)
    if (mode() === "editing") timer = setTimeout(() => void persist(), AUTOSAVE_MS)
  }
  const change = (patch: Partial<Doc>) => {
    setDoc((d) => ({ ...d, ...patch }))
    setSave("dirty")
    schedule()
  }
  const changeMeta = (f: ContentKindField, v: unknown) => {
    setMeta((m) => ({ ...m, [f.id]: v }))
    metaDirty.add(f.id)
    setSave("dirty")
    if (f.type !== "href" || hrefOK(String(v))) schedule()
    else clearTimeout(timer)
  }
  onCleanup(() => {
    clearTimeout(timer)
    if (save() === "dirty") void persist()
  })

  /** Applies a document made elsewhere (an accepted suggestion, a restored revision) and saves it. */
  const apply = async (d: Doc, source: "studio" | "agent") => {
    setDoc(d)
    setEditorMd(toEditorMarkdown(d.content, mediaBase))
    await persist(d, source)
  }

  // Changes from elsewhere (an MCP agent, the site admin): on focus and every 30 s.
  const check = async () => {
    const cur = entry()
    if (!cur || save() === "saving") return
    try {
      const e = await api.contentEntry(props.projectId, props.entryId)
      if (e.version <= cur.version) return
      const source = await latestSource()
      if (save() === "saved") {
        show(e)
        setNotice(tc("changed.loaded", { version: e.version, source: sourceLabel(source) }))
      } else {
        setRemote({ entry: e, source })
      }
    } catch {
      /* the next check */
    }
  }
  const poll = setInterval(() => void check(), POLL_MS)
  const onFocus = () => void check()
  window.addEventListener("focus", onFocus)
  const onKey = (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault()
      void persist()
    }
  }
  window.addEventListener("keydown", onKey)
  onCleanup(() => {
    clearInterval(poll)
    window.removeEventListener("focus", onFocus)
    window.removeEventListener("keydown", onKey)
  })

  const openHistory = async (which: "history" | "catchup") => {
    setPanel(which)
    await latestSource()
  }
  const catchup = createMemo(() => catchUp(revisions() ?? [], lastVisit))
  const restore = async (r: ContentRevision) => {
    setPanel("")
    await apply(docOf(r.snapshot), "studio")
  }
  const publish = async () => {
    const next = entry()?.status === "published" ? "draft" : "published"
    await persist(doc(), "studio", { status: next })
  }
  const remove = async () => {
    try {
      await api.deleteContentEntry(props.projectId, props.entryId)
      props.onDeleted()
    } catch (e) {
      setSaveError(errText(e))
      setPanel("")
    }
  }

  const saveText = () => {
    switch (save()) {
      case "saving":
        return tc("save.saving")
      case "dirty":
        return tc("save.dirty")
      case "failed":
        return tc("save.failed", { error: saveError() })
      default:
        return tc("save.saved", { version: entry()?.version ?? 0 })
    }
  }

  return (
    <Show when={entry()} fallback={<Box class="content-empty"><Show when={loadError()} fallback={<ContentIcon name="loader" class="spin" />}><Text class="form-error">{loadError()}</Text></Show></Box>}>
      <Box class="content-main">
        <Box class="content-bar" data-content-bar>
          <Text tag="span" class="content-save" data-save={save()} role="status">{saveText()}</Text>
          <Box class="content-bar-actions">
            <Button class="btn ghost" type="button" onClick={() => void openHistory("catchup")} data-content-catchup>
              <ContentIcon name="bell" size={14} /><Text tag="span">{tc("catchup.button")}</Text>
            </Button>
            <Button class="btn ghost" type="button" onClick={() => void openHistory("history")} data-content-history>
              <ContentIcon name="history" size={14} /><Text tag="span">{tc("history.button")}</Text>
            </Button>
            <Select class="input content-mode" aria-label={tc("mode.label")} value={mode()}
              onChange={(e) => setMode(e.currentTarget.value === "viewing" ? "viewing" : "editing")} data-content-mode>
              <SelectOption value="editing">{tc("mode.editing")}</SelectOption>
              <SelectOption value="viewing">{tc("mode.viewing")}</SelectOption>
            </Select>
            <Show when={save() === "dirty" || save() === "failed"}>
              <Button class="btn" type="button" onClick={() => void persist()}>{tc("save.now")}</Button>
            </Show>
            <Button class="btn primary" type="button" onClick={() => void publish()} data-content-publish>
              <ContentIcon name="globe" size={14} />
              <Text tag="span">{entry()?.status === "published" ? tc("publish.unpublish") : tc("publish.publish")}</Text>
            </Button>
            <Button class="btn ghost" type="button" aria-label={tc("delete.button")} title={tc("delete.button")} onClick={() => setPanel("delete")}>
              <ContentIcon name="trash" size={14} />
            </Button>
          </Box>
        </Box>

        <Show when={remote()}>
          {(r) => (
            <Box class="content-banner" role="alert" data-content-remote>
              <Text tag="span">{tc("changed.title", { version: r().entry.version, source: sourceLabel(r().source) })}</Text>
              <Button class="btn" type="button" onClick={() => { show(r().entry); setRemote(null) }}>{tc("changed.load")}</Button>
              <Button class="btn ghost" type="button" onClick={() => { setRemote(null); void persist() }}>{tc("changed.keep")}</Button>
            </Box>
          )}
        </Show>
        <Show when={notice()}>
          <Box class="content-banner info" role="status">
            <Text tag="span">{notice()}</Text>
            <Button class="btn ghost" type="button" aria-label={tc("agent.name")} onClick={() => setNotice("")}><ContentIcon name="x" size={14} /></Button>
          </Box>
        </Show>

        <Box class="content-split">
          <Box class="content-doc" data-content-doc>
            <Box class="content-cover">
              <Show when={hasCover()}>
              <Show when={doc().cover} fallback={
                <Button class="btn ghost" type="button" disabled={mode() === "viewing"} onClick={() => setPanel("cover")} data-content-cover-add>
                  <ContentIcon name="image" size={14} /><Text tag="span">{tc("doc.coverAdd")}</Text>
                </Button>
              }>
                <Image class="content-cover-img" src={editorURL(doc().cover, mediaBase)} alt={tc("doc.coverAlt")} />
                <Show when={mode() === "editing"}>
                  <Box class="content-cover-actions">
                    <Button class="btn" type="button" onClick={() => setPanel("cover")}>{tc("doc.coverChange")}</Button>
                    <Button class="btn ghost" type="button" onClick={() => change({ cover: "" })}>{tc("doc.coverRemove")}</Button>
                  </Box>
                </Show>
              </Show>
              </Show>
            </Box>
            <Textarea class="content-title" rows={1} placeholder={tc("doc.titlePlaceholder")} aria-label={tc("doc.titlePlaceholder")} value={doc().title}
              readOnly={mode() === "viewing"} onKeyDown={titleKeyDown} onInput={(e) => {
                const one = oneLineTitle(e.currentTarget.value)
                if (one !== e.currentTarget.value) e.currentTarget.value = one
                growTitle(e.currentTarget)
                change({ title: one })
              }} data-content-title />
            <Textarea class="content-excerpt" rows={2} placeholder={tc("doc.excerptPlaceholder")} aria-label={tc("doc.excerpt")} value={doc().excerpt}
              readOnly={mode() === "viewing"} onInput={(e) => change({ excerpt: e.currentTarget.value })} data-content-excerpt />
            <Show when={metaFields().length > 0}>
              <Box class="content-fields" data-content-fields={entry()?.kind}>
                <For each={metaFields()}>
                  {(f) => <MetaInput field={f} value={meta()[f.id]} readOnly={mode() === "viewing"} onChange={(v) => changeMeta(f, v)} />}
                </For>
              </Box>
            </Show>
            <Box class="content-editor">
              <EditorY
                markdown={editorMd()}
                labels={editorLabels()}
                readonly={mode() === "viewing"}
                onInsertReady={(fn) => {
                  insert = fn
                }}
                onMarkdown={(md) => {
                  const content = fromEditorMarkdown(bodyOfMarkdown(md), mediaBase)
                  if (content.trim() !== doc().content.trim()) change({ content })
                }}
              />
            </Box>
          </Box>

          <AgentPanel projectId={props.projectId} entryId={props.entryId} doc={doc} mediaBase={mediaBase}
            beforeRun={async () => { if (save() !== "saved") await persist() }}
            apply={(d) => apply(d, "agent")}
            insert={(md) => insert?.(toEditorMarkdown(md, mediaBase))} />
        </Box>
      </Box>

      <Show when={panel() === "history" || panel() === "catchup"}>
        <Modal title={panel() === "history" ? tc("history.title") : tc("catchup.title")} onClose={() => setPanel("")}>
          <Show when={revisions()} fallback={<ContentIcon name="loader" class="spin" />}>
            <Show when={panel() === "catchup"}>
              <Text class="content-muted" data-content-catchup-summary>
                {!lastVisit
                  ? tc("catchup.first")
                  : catchup().revs.length === 0
                    ? tc("catchup.none")
                    : tc("catchup.count", {
                      count: catchup().revs.length,
                      sources: Object.entries(catchup().bySource).map(([s, n]) => `${sourceLabel(s)} ${n}`).join(", "),
                    })}
              </Text>
            </Show>
            <Show when={panel() === "history"}><Text class="content-muted">{tc("history.lead")}</Text></Show>
            <Show when={(panel() === "history" ? revisions()! : catchup().revs).length > 0}
              fallback={<Show when={panel() === "history"}><Text class="content-muted">{tc("history.empty")}</Text></Show>}>
              <Box tag="ul" class="content-revs">
                <For each={panel() === "history" ? revisions()! : catchup().revs}>
                  {(r) => (
                    <Box tag="li" class="content-rev" data-content-rev={r.version}>
                      <Box>
                        <Text tag="span" class="content-rev-title">{r.snapshot?.title || tc("list.untitled")}</Text>
                        <Text tag="span" class="content-muted">
                          {tc("history.item", { version: r.version, source: sourceLabel(sourceOf(r)), when: when(r.created_at) })}
                        </Text>
                      </Box>
                      <Show when={r.version === entry()?.version} fallback={
                        <Show when={panel() === "history" && r.snapshot}>
                          <Button class="btn ghost" type="button" onClick={() => void restore(r)}>
                            <ContentIcon name="restore" size={14} /><Text tag="span">{tc("history.restore")}</Text>
                          </Button>
                        </Show>
                      }>
                        <Text tag="span" class="content-status">{tc("history.current")}</Text>
                      </Show>
                    </Box>
                  )}
                </For>
              </Box>
            </Show>
          </Show>
        </Modal>
      </Show>

      <Show when={panel() === "cover" || panel() === "insert"}>
        <MediaPicker projectId={props.projectId} mediaBase={mediaBase} onClose={() => setPanel("")}
          onPick={(m) => {
            if (panel() === "cover") change({ cover: m.url })
            else insert?.(toEditorMarkdown(m.markdown, mediaBase))
            setPanel("")
          }} />
      </Show>

      <Show when={panel() === "delete"}>
        <Modal title={tc("delete.button")} onClose={() => setPanel("")}>
          <Text>{tc("delete.confirm")}</Text>
          <Box class="content-actions">
            <Button class="btn danger" type="button" onClick={() => void remove()} data-content-delete>{tc("delete.button")}</Button>
            <Button class="btn ghost" type="button" onClick={() => setPanel("")}>{tc("sugg.reject")}</Button>
          </Box>
        </Modal>
      </Show>
    </Show>
  )
}

/** One metadata field of the entry's kind, typed from the manifest (a link must be a site path or an http(s) URL). */
function MetaInput(props: { field: ContentKindField; value: unknown; readOnly: boolean; onChange: (v: unknown) => void }): JSX.Element {
  const label = () => props.field.label || props.field.id
  const text = () => String(props.value ?? "")
  const bad = () => props.field.type === "href" && !hrefOK(text())
  return (
    <Show when={props.field.type !== "boolean"} fallback={
      <Label class="settings-check content-field">
        <Checkbox checked={props.value === true} disabled={props.readOnly} data-content-field={props.field.id}
          onChange={(e) => props.onChange(e.currentTarget.checked)} />
        <Text tag="span">{label()}</Text>
      </Label>
    }>
      <Label class="content-field">
        <Text tag="span" class="content-muted">{label()}</Text>
        <Input class="input" value={text()} readOnly={props.readOnly} data-content-field={props.field.id} aria-invalid={bad() ? "true" : undefined}
          type={props.field.type === "integer" ? "number" : props.field.type === "date" ? "date" : "text"}
          placeholder={props.field.type === "href" ? tc("doc.linkPlaceholder") : undefined}
          onInput={(e) => props.onChange(e.currentTarget.value)} />
        <Show when={bad()}><Text tag="span" class="form-error">{tc("doc.badLink")}</Text></Show>
      </Label>
    </Show>
  )
}

function Modal(props: { title: string; onClose: () => void; children: JSX.Element }): JSX.Element {
  return (
    <Portal>
    <Box class="modal-backdrop" role="presentation" onClick={() => props.onClose()} onKeyDown={(e) => { if (e.key === "Escape") props.onClose() }}>
      <Box class="modal-card content-modal" role="dialog" aria-modal="true" aria-label={props.title} onClick={(e) => e.stopPropagation()}>
        <Box class="content-modal-head">
          <Text tag="h2" class="content-list-title">{props.title}</Text>
          <Button class="btn ghost" type="button" aria-label={tc("history.title")} onClick={() => props.onClose()}><ContentIcon name="x" size={14} /></Button>
        </Box>
        {props.children}
      </Box>
    </Box>
    </Portal>
  )
}

/** The site's images, and an upload (PNG, JPEG, WebP up to 5 MB). */
function MediaPicker(props: { projectId: string; mediaBase: string; onPick: (m: ContentMedia) => void; onClose: () => void }): JSX.Element {
  const [tick, setTick] = createSignal(0)
  const [media] = createResource(tick, () => api.contentMedia(props.projectId).then((r) => r.data))
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal("")
  const upload = async (f: File | undefined) => {
    if (!f) return
    setBusy(true)
    setError("")
    try {
      const m = await api.uploadContentMedia(props.projectId, { filename: f.name, data: await readFile(f), alt: f.name.replace(/\.[a-z0-9]+$/i, "").replace(/[-_]+/g, " ") })
      setTick((n) => n + 1)
      props.onPick(m)
    } catch (e) {
      setError(errText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal title={tc("doc.pick")} onClose={props.onClose}>
      <Text class="content-muted">{tc("doc.pickLead")}</Text>
      <Label class="btn content-upload">
        <ContentIcon name="upload" size={14} />
        <Text tag="span">{busy() ? tc("doc.uploading") : tc("doc.upload")}</Text>
        <Input class="content-file" type="file" accept="image/png,image/jpeg,image/webp" disabled={busy()}
          onChange={(e) => void upload(e.currentTarget.files?.[0])} data-content-upload />
      </Label>
      <Show when={error()}><Text class="form-error" role="alert">{error()}</Text></Show>
      <Show when={(media() ?? []).length > 0} fallback={<Show when={!media.loading}><Text class="content-muted">{tc("doc.noImages")}</Text></Show>}>
        <Box tag="ul" class="content-media">
          <For each={media()}>
            {(m) => (
              <Box tag="li">
                <Button class="content-media-item" type="button" onClick={() => props.onPick(m)} aria-label={m.alt || m.url} data-content-media={m.url}>
                  <Image src={editorURL(m.url, props.mediaBase)} alt={m.alt || ""} loading="lazy" />
                </Button>
              </Box>
            )}
          </For>
        </Box>
      </Show>
    </Modal>
  )
}

type Message = { role: "you" | "agent" | "error"; text: string }

const CHIPS: { label: ContentKey; ask: ContentKey }[] = [
  { label: "chip.tone", ask: "ask.tone" },
  { label: "chip.improve", ask: "ask.improve" },
  { label: "chip.format", ask: "ask.format" },
  { label: "chip.illustrate", ask: "ask.illustrate" },
]
const MORE: { label: ContentKey; ask: ContentKey }[] = [
  { label: "chip.shorten", ask: "ask.shorten" },
  { label: "chip.expand", ask: "ask.expand" },
  { label: "chip.grammar", ask: "ask.grammar" },
  { label: "chip.excerpt", ask: "ask.excerpt" },
]

/**
 * The built-in agent (ADR 0011): the project's coding agent in a chat of its own per article, editing the article as a
 * file; its edits come back as suggestions (or are applied at once with Allow editing).
 */
function AgentPanel(props: {
  projectId: string
  entryId: string
  doc: () => Doc
  mediaBase: string
  beforeRun: () => Promise<void>
  apply: (d: Doc) => Promise<void>
  insert: (md: string) => void
}): JSX.Element {
  const chatKey = `buildy.content.chat.${props.projectId}.${props.entryId}`
  const allowKey = `buildy.content.allow.${props.projectId}`
  const [allow, setAllow] = createSignal(store.get(allowKey) === "1")
  const [text, setText] = createSignal("")
  const [busy, setBusy] = createSignal(false)
  const [more, setMore] = createSignal(false)
  const [plus, setPlus] = createSignal(false)
  const [picker, setPicker] = createSignal(false)
  const [messages, setMessages] = createSignal<Message[]>([])
  const [draft, setDraft] = createSignal<ContentDraft | null>(null)
  const [rejected, setRejected] = createSignal<Set<string>>(new Set())
  const suggestions = createMemo<Suggestion[]>(() => {
    const d = draft()
    return d ? suggestionsOf(props.doc(), d, rejected()) : []
  })
  createEffect(on(allow, (v) => store.set(allowKey, v ? "1" : "")))
  const say = (m: Message) => setMessages((all) => [...all, m])

  const chat = async (): Promise<string> => {
    const saved = store.get(chatKey)
    if (saved) return saved
    const s = await api.createAgentSession(props.projectId)
    store.set(chatKey, s.session.id)
    return s.session.id
  }

  const run = async (instruction: string) => {
    if (busy() || !instruction.trim()) return
    setBusy(true)
    setMore(false)
    say({ role: "you", text: instruction })
    try {
      await props.beforeRun()
      const media = await api.contentMedia(props.projectId).then((r) => r.data.map((m) => ({ url: m.url, alt: m.alt ?? "" }))).catch(() => [])
      const d = props.doc()
      let sid = await chat()
      try {
        await api.putContentDraft(props.projectId, sid, props.entryId, { ...d, media })
      } catch (e) {
        if (!(e instanceof ApiError) || e.status !== 404) throw e
        store.set(chatKey, "")
        sid = await chat()
        await api.putContentDraft(props.projectId, sid, props.entryId, { ...d, media })
      }
      const caps = await api.agentCapabilities(props.projectId)
      const model = caps.models.find((m) => m.id === "cursor/auto") ?? caps.models[0]
      const out = await api.promptAgent(props.projectId, sid, agentPrompt(d.title, instruction, props.entryId), model?.id ?? "")
      if (out && out.status === "error") throw new Error(out.error || "error")
      const next = await api.contentDraft(props.projectId, sid, props.entryId)
      setRejected(new Set<string>())
      setDraft(next)
      if (out && out.text) say({ role: "agent", text: out.text })
      const found = suggestionsOf(props.doc(), next)
      if (found.length === 0) say({ role: "agent", text: tc("agent.noChanges") })
      else if (allow()) {
        await props.apply(acceptSuggestions(props.doc(), next, new Set(found.map((s) => s.id))))
        say({ role: "agent", text: tc("agent.applied", { count: found.length }) })
      }
    } catch (e) {
      say({ role: "error", text: tc("agent.failed", { error: errText(e) }) })
    } finally {
      setBusy(false)
    }
  }

  const accept = async (ids: string[]) => {
    const d = draft()
    if (!d) return
    await props.apply(acceptSuggestions(props.doc(), d, new Set(ids)))
  }
  const reject = (ids: string[]) => setRejected((cur) => new Set([...cur, ...ids]))

  const send = () => {
    const v = text().trim()
    if (!v) return
    setText("")
    void run(v)
  }

  return (
    <Box tag="aside" class="content-agent" aria-label={tc("agent.title")} data-content-agent>
      <Box class="content-agent-head">
        <ContentIcon name="sparkles" size={16} />
        <Text tag="h2" class="content-list-title">{tc("agent.title")}</Text>
      </Box>
      <Label class="content-allow" title={tc("agent.allowHint")}>
        <Checkbox role="switch" checked={allow()} onChange={(e) => setAllow(e.currentTarget.checked)} data-content-allow />
        <Text tag="span">{tc("agent.allow")}</Text>
      </Label>

      <Box class="content-agent-body">
        <Show when={messages().length === 0 && suggestions().length === 0}>
          <Text class="content-muted">{tc("agent.lead")}</Text>
        </Show>
        <For each={messages()}>
          {(m) => (
            <Box class="content-msg" data-role={m.role}>
              <Text tag="span" class="content-msg-who">{m.role === "you" ? tc("agent.you") : tc("agent.name")}</Text>
              <Text class={m.role === "error" ? "form-error" : ""}>{m.text}</Text>
            </Box>
          )}
        </For>
        <Show when={busy()}>
          <Box class="content-msg" role="status"><ContentIcon name="loader" class="spin" /><Text tag="span">{tc("agent.working")}</Text></Box>
        </Show>

        <Show when={suggestions().length > 0}>
          <Box class="content-suggs" data-content-suggestions>
            <Box class="content-suggs-head">
              <Text tag="span" class="content-rev-title">{tc("sugg.count", { count: suggestions().length })}</Text>
              <Button class="btn primary" type="button" onClick={() => void accept(suggestions().map((s) => s.id))} data-content-accept-all>{tc("sugg.acceptAll")}</Button>
              <Button class="btn ghost" type="button" onClick={() => reject(suggestions().map((s) => s.id))}>{tc("sugg.rejectAll")}</Button>
            </Box>
            <For each={suggestions()}>
              {(s) => (
                <Box class="content-sugg" data-content-suggestion={s.kind}>
                  <Text tag="span" class="content-sugg-kind">{tc(`sugg.kind.${s.kind}` as ContentKey)}</Text>
                  <Show when={(s.kind === "body" ? s.before.join("\n\n") : s.before)}>
                    {(b) => <Text class="content-del" aria-label={tc("sugg.removed")}>{b()}</Text>}
                  </Show>
                  <Show when={(s.kind === "body" ? s.after.join("\n\n") : s.after)}>
                    {(a) => <Text class="content-ins" aria-label={tc("sugg.added")}>{a()}</Text>}
                  </Show>
                  <Box class="content-actions">
                    <Button class="btn" type="button" onClick={() => void accept([s.id])} data-content-accept>
                      <ContentIcon name="check" size={14} /><Text tag="span">{tc("sugg.accept")}</Text>
                    </Button>
                    <Button class="btn ghost" type="button" onClick={() => reject([s.id])}>
                      <ContentIcon name="x" size={14} /><Text tag="span">{tc("sugg.reject")}</Text>
                    </Button>
                  </Box>
                </Box>
              )}
            </For>
          </Box>
        </Show>
      </Box>

      <Box class="content-chips">
        <For each={more() ? [...CHIPS, ...MORE] : CHIPS}>
          {(c) => <Button class="content-chip" type="button" disabled={busy()} onClick={() => void run(tc(c.ask))}>{tc(c.label)}</Button>}
        </For>
        <Show when={!more()}>
          <Button class="content-chip" type="button" onClick={() => setMore(true)}>{tc("chip.more")}</Button>
        </Show>
      </Box>

      <Box class="content-prompt">
        <Show when={plus()}>
          <Box class="content-plus-menu">
            <Button class="btn ghost" type="button" onClick={() => { setPlus(false); setPicker(true) }}>
              <ContentIcon name="image" size={14} /><Text tag="span">{tc("agent.insertImage")}</Text>
            </Button>
          </Box>
        </Show>
        <Textarea class="input content-prompt-input" rows={3} placeholder={tc("agent.prompt")} aria-label={tc("agent.prompt")} value={text()}
          onInput={(e) => setText(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault()
              send()
            }
          }} data-content-prompt />
        <Box class="content-prompt-row">
          <Button class="btn ghost" type="button" aria-label={tc("agent.more")} title={tc("agent.more")} aria-expanded={plus()} onClick={() => setPlus(!plus())}>
            <ContentIcon name="plus" size={16} />
          </Button>
          <Text tag="span" class="content-muted">{tc("agent.chat")}</Text>
          <Button class="btn primary" type="button" disabled={busy() || !text().trim()} aria-label={tc("agent.send")} onClick={send} data-content-send>
            <ContentIcon name="send" size={16} />
          </Button>
        </Box>
      </Box>

      <Show when={picker()}>
        <MediaPicker projectId={props.projectId} mediaBase={props.mediaBase} onClose={() => setPicker(false)}
          onPick={(m) => { props.insert(m.markdown); setPicker(false) }} />
      </Show>
    </Box>
  )
}

/** A title is one logical line: line breaks (typed or pasted) become spaces. */
export function oneLineTitle(v: string): string {
  return v.replace(/\r?\n|\r/g, " ")
}

/** Enter does not break the title (the field wraps long titles on its own). */
function titleKeyDown(e: KeyboardEvent): void {
  if (e.key === "Enter") e.preventDefault()
}

/** The title field grows with its text (CSS field-sizing where the engine has it; else from its scroll height). */
function growTitle(el: HTMLTextAreaElement | null): void {
  if (!el || (typeof CSS !== "undefined" && CSS.supports?.("field-sizing", "content"))) return
  el.style.height = "auto"
  el.style.height = `${el.scrollHeight}px`
}
