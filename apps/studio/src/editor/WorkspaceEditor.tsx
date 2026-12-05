import {
  For,
  Show,
  createEffect,
  createSignal,
  onCleanup,
  type JSX,
} from "solid-js"
import {
  type HostClient,
  type SetupProgress,
  type WorkspaceTreeNode,
} from "../api"
import { useHost } from "../host/context"
import { CodeEditor } from "../vendor-ui/codemirror/CodeEditor"
import { MarkdownView } from "../vendor-ui/MarkdownView"
import {
  clampTreePct,
  persistTreeOpen,
  persistTreePct,
  readTreeOpen,
  readTreePct,
  treePctFromPointer,
  MAX_TREE_PCT,
  MIN_TREE_PCT,
} from "./tree-split"
import { Box, Button, Text } from "../primitives"
import { cssVars } from "../lib/css-vars"
import { AppIcon } from "../app-icons"
import { t } from "../i18n"
import { ArchiveButton, ImportDropZone, ImportZipLink } from "./ArchiveButton"
import { countTreeFiles } from "./tree-count"
import { FileOpDialog } from "./FileOpDialog"
import { TreeMenu, type TreeMenuItem } from "./TreeMenu"
import {
  collectPaths,
  defaultCopyPath,
  findNode,
  isSameOrInside,
  isSaveShortcut,
  newEntryDir,
  remapPath,
  treeKeyAction,
  isProtectedPath,
  type FileOpRequest,
  type TreeAction,
} from "./file-ops"
import { WaitProgress } from "./WaitProgress"
import { importProgressText } from "./import-progress"
import "./editor-empty.css"
import "./file-ops.css"

export type WorkspaceEditorProps = {
  projectId: string
  /** Bump to reload the file tree (shared side toolbar Refresh). */
  refreshTick?: number
}

function isMarkdownPath(filePath: string): boolean {
  return /\.(md|mdx|mdc|markdown)$/i.test(filePath)
}

type PickedNode = { path: string; type: "file" | "dir" }

function TreeNode(props: {
  node: WorkspaceTreeNode
  depth: number
  selected: string | null
  picked: string | null
  onOpen: (path: string) => void
  onPick: (node: PickedNode) => void
  onMenu: (node: PickedNode, x: number, y: number) => void
  onAction: (action: TreeAction, node: PickedNode) => void
}): JSX.Element {
  const [open, setOpen] = createSignal(props.depth < 2)
  const isDir = () => props.node.type === "dir"
  const isSelected = () =>
    !isDir() && props.selected === props.node.path
  const me = (): PickedNode => ({ path: props.node.path, type: props.node.type })

  return (
    <Box tag="li" class="ws-tree-item" classList={{ "is-dir": isDir() }}>
      <Button
        type="button"
        class="ws-tree-row"
        classList={{ selected: isSelected(), picked: props.picked === props.node.path }}
        ref={(el) => cssVars(el, () => ({ "--ws-depth": String(props.depth) }))}
        onClick={() => {
          props.onPick(me())
          if (isDir()) setOpen((v) => !v)
          else props.onOpen(props.node.path)
        }}
        onContextMenu={(e: MouseEvent) => {
          e.preventDefault()
          props.onPick(me())
          // The ContextMenu key and Shift+F10 report no pointer: open the menu at the row.
          const at = (e.currentTarget as HTMLElement).getBoundingClientRect()
          const keyboard = e.clientX === 0 && e.clientY === 0
          props.onMenu(me(), keyboard ? at.left + 24 : e.clientX, keyboard ? at.bottom : e.clientY)
        }}
        onKeyDown={(e: KeyboardEvent) => {
          const action = treeKeyAction(e.key)
          if (!action) return
          e.preventDefault()
          props.onAction(action, me())
        }}
      >
        <Text tag="span" class="ws-tree-glyph" aria-hidden="true">
          <Show when={isDir()}>
            <AppIcon name={open() ? "chevron-down" : "chevron-right"} size={12} />
          </Show>
        </Text>
        <Text tag="span" class="ws-tree-name">{props.node.name}</Text>
      </Button>
      <Show when={isDir() && open() && props.node.children?.length}>
        <Box tag="ul" class="ws-tree-children">
          <For each={props.node.children}>
            {(child) => (
              <TreeNode
                node={child}
                depth={props.depth + 1}
                selected={props.selected}
                picked={props.picked}
                onOpen={props.onOpen}
                onPick={props.onPick}
                onMenu={props.onMenu}
                onAction={props.onAction}
              />
            )}
          </For>
        </Box>
      </Show>
    </Box>
  )
}

/**
 * Studio workspace surface: file tree + CodeMirror editor.
 * Markdown files can toggle a GFM + Mermaid preview (same pipeline as chat).
 */
export function WorkspaceEditor(props: WorkspaceEditorProps): JSX.Element {
  const hostClient = useHost()
  const host = (): HostClient => hostClient
  const [tree, setTree] = createSignal<WorkspaceTreeNode[]>([])
  const [selected, setSelected] = createSignal<string | null>(null)
  const [content, setContent] = createSignal("")
  const [draft, setDraft] = createSignal("")
  const [dirty, setDirty] = createSignal(false)
  const [loading, setLoading] = createSignal(false)
  const [saving, setSaving] = createSignal(false)
  const [error, setError] = createSignal("")
  const [view, setView] = createSignal<"edit" | "preview">("edit")
  const [treePct, setTreePct] = createSignal(readTreePct())
  const [treeOpen, setTreeOpen] = createSignal(readTreeOpen())
  const [splitting, setSplitting] = createSignal(false)
  const [importStartedAt, setImportStartedAt] = createSignal<number | null>(null)
  const [setup, setSetup] = createSignal<SetupProgress | null>(null)
  const [picked, setPicked] = createSignal<PickedNode | null>(null)
  const [menu, setMenu] = createSignal<{ node: PickedNode; x: number; y: number } | null>(null)
  const [op, setOp] = createSignal<{ req: FileOpRequest; run: (value: string) => Promise<void> } | null>(null)
  let discardAnswer: ((leave: boolean) => void) | undefined
  let bodyEl: HTMLElement | undefined

  // While the import request is open the host says what it does (Rust: toolchain, crates, build); an older host says nothing.
  createEffect(() => {
    const id = props.projectId
    if (importStartedAt() === null) {
      setSetup(null)
      return
    }
    let cancelled = false
    const poll = () =>
      host()
        .status(id)
        .then((st) => {
          if (!cancelled) setSetup(st.setup ?? null)
        })
        .catch(() => undefined)
    const timer = setInterval(() => void poll(), 2000)
    onCleanup(() => {
      cancelled = true
      clearInterval(timer)
    })
  })

  const onImportStart = () => setImportStartedAt(Date.now())
  const onImported = () => {
    setImportStartedAt(null)
    void loadTree()
  }
  const onImportError = (message: string) => {
    setImportStartedAt(null)
    setError(message)
  }

  const toggleTree = () => {
    setTreeOpen((open) => {
      const next = !open
      persistTreeOpen(next)
      return next
    })
  }

  const startTreeSplit = (event: PointerEvent) => {
    if (!bodyEl || !treeOpen()) return
    event.preventDefault()
    const handle = event.currentTarget as HTMLElement
    handle.setPointerCapture(event.pointerId)
    setSplitting(true)
    let latest = treePct()

    const onMove = (ev: PointerEvent) => {
      if (!bodyEl) return
      latest = treePctFromPointer(ev.clientX, bodyEl.getBoundingClientRect())
      setTreePct(latest)
    }
    const onUp = (ev: PointerEvent) => {
      handle.releasePointerCapture(ev.pointerId)
      handle.removeEventListener("pointermove", onMove)
      handle.removeEventListener("pointerup", onUp)
      handle.removeEventListener("pointercancel", onUp)
      setSplitting(false)
      persistTreePct(latest)
    }
    handle.addEventListener("pointermove", onMove)
    handle.addEventListener("pointerup", onUp)
    handle.addEventListener("pointercancel", onUp)
  }

  const loadTree = async () => {
    setError("")
    try {
      const res = await host().listProjectFiles(props.projectId)
      setTree(res.tree)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load files")
    }
  }

  createEffect(() => {
    const id = props.projectId
    setSelected(null)
    setPicked(null)
    setMenu(null)
    setOp(null)
    setContent("")
    setDraft("")
    setDirty(false)
    setView("edit")
    void loadTree()
    void id
  })

  createEffect(() => {
    const tick = props.refreshTick ?? 0
    if (tick <= 0) return
    void loadTree()
  })


  /** Asks before unsaved changes of the open file are dropped; resolves true when the caller may go on. */
  const confirmDiscard = (filePath: string) =>
    new Promise<boolean>((resolve) => {
      discardAnswer = resolve
      setOp({
        req: { kind: "discard", path: filePath },
        run: async () => {
          setOp(null)
          discardAnswer = undefined
          resolve(true)
        },
      })
    })

  const cancelOp = () => {
    setOp(null)
    discardAnswer?.(false)
    discardAnswer = undefined
  }

  const openFile = async (filePath: string) => {
    const current = selected()
    if (dirty() && current && current !== filePath) {
      if (!(await confirmDiscard(current))) return
    }
    setLoading(true)
    setError("")
    setView("edit")
    try {
      const res = await host().readProjectFile(props.projectId, filePath)
      setSelected(res.path)
      setContent(res.content)
      setDraft(res.content)
      setDirty(false)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not open file")
    } finally {
      setLoading(false)
    }
  }

  const save = async () => {
    const filePath = selected()
    if (!filePath || !dirty() || saving()) return
    const text = draft()
    setSaving(true)
    setError("")
    try {
      await host().writeProjectFile(props.projectId, filePath, text)
      setContent(text)
      // Typing while the save ran keeps the file dirty.
      setDirty(draft() !== text)
      void loadTree()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save file")
    } finally {
      setSaving(false)
    }
  }

  // Closing or reloading the tab with unsaved changes asks first.
  createEffect(() => {
    if (!dirty()) return
    const guard = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ""
    }
    window.addEventListener("beforeunload", guard)
    onCleanup(() => window.removeEventListener("beforeunload", guard))
  })

  const taken = () => collectPaths(tree())

  const afterOp = async () => {
    setError("")
    await loadTree()
  }

  // Create, rename, move, copy and delete are refused by the host inside .git, .cursor and .vibechat (403); the tree
  // says so before asking. Opening and saving a file there stays possible.
  const protectedPicked = () => isProtectedPath(picked()?.path)

  const startAction = (action: TreeAction, node: PickedNode | null) => {
    setMenu(null)
    if (isProtectedPath(node?.path)) {
      setError(t("editor.protectedAction"))
      return
    }
    const dir = newEntryDir(node)
    switch (action) {
      case "new-file":
      case "new-dir": {
        const type = action === "new-file" ? "file" : "dir"
        setOp({
          req: { kind: "create", type, initial: dir ? `${dir}/` : "" },
          run: async (to) => {
            await host().createProjectEntry(props.projectId, to, type)
            setOp(null)
            await afterOp()
            setPicked({ path: to, type })
            if (type === "file" && !dirty()) await openFile(to)
          },
        })
        return
      }
      case "rename": {
        if (!node) return
        setOp({
          req: { kind: "rename", path: node.path, isDir: node.type === "dir" },
          run: async (to) => {
            await host().renameProjectEntry(props.projectId, node.path, to)
            setOp(null)
            const open = selected()
            if (open) setSelected(remapPath(open, node.path, to))
            setPicked({ path: to, type: node.type })
            await afterOp()
          },
        })
        return
      }
      case "copy": {
        if (!node) return
        setOp({
          req: { kind: "copy", path: node.path, isDir: node.type === "dir", initial: defaultCopyPath(node.path, taken()) },
          run: async (to) => {
            await host().copyProjectEntry(props.projectId, node.path, to)
            setOp(null)
            setPicked({ path: to, type: node.type })
            await afterOp()
          },
        })
        return
      }
      case "delete": {
        if (!node) return
        const open = selected()
        const inside = Boolean(open && isSameOrInside(open, node.path))
        setOp({
          req: { kind: "delete", path: node.path, isDir: node.type === "dir", unsavedInside: inside && dirty() },
          run: async () => {
            await host().deleteProjectEntry(props.projectId, node.path, node.type === "dir")
            setOp(null)
            if (inside) {
              setSelected(null)
              setContent("")
              setDraft("")
              setDirty(false)
            }
            setPicked(null)
            await afterOp()
          },
        })
        return
      }
    }
  }

  const menuItems = (): TreeMenuItem[] => {
    const off = isProtectedPath(menu()?.node.path)
    return [
      { action: "new-file", label: t("editor.newFile"), icon: "file-plus", disabled: off },
      { action: "new-dir", label: t("editor.newFolder"), icon: "folder-plus", disabled: off },
      { action: "rename", label: t("editor.rename"), icon: "pencil", disabled: off },
      { action: "copy", label: t("editor.copy"), icon: "copy", disabled: off },
      { action: "delete", label: t("common.delete"), icon: "trash", danger: true, disabled: off },
    ]
  }

  const onDraftInput = (value: string) => {
    setDraft(value)
    setDirty(value !== content())
  }

  const canPreview = () => {
    const p = selected()
    return Boolean(p && isMarkdownPath(p))
  }

  return (
    <Box
      class="workspace-editor"
      onKeyDown={(e: KeyboardEvent) => {
        // Ctrl+S or Cmd+S anywhere in the editor saves (CodeMirror handles it while it has focus), never the browser's page save.
        if (!isSaveShortcut(e)) return
        e.preventDefault()
        if (!(e.target as HTMLElement | null)?.closest(".cm-editor")) void save()
      }}
    >
      <Show when={error()}>
        <Box class="ws-editor-banner">{error()}</Box>
      </Show>

      <Box
        class="ws-editor-body"
        classList={{
          "is-splitting": splitting(),
          "tree-collapsed": !treeOpen(),
        }}
        ref={(el) => {
          bodyEl = el
          cssVars(el, () => ({ "--ws-tree-width": `${treePct()}%` }))
        }}
      >
        <Box tag="aside" class="ws-tree-pane" aria-label={t("editor.workspaceFiles")} aria-hidden={!treeOpen()}>
          <Box class="ws-tree-tools" role="toolbar" aria-label={t("editor.fileToolbar")}>
            <Button
              type="button"
              class="ws-tool"
              title={protectedPicked() ? t("editor.protectedAction") : t("editor.newFile")}
              aria-label={t("editor.newFile")}
              disabled={protectedPicked()}
              onClick={() => startAction("new-file", picked())}
            >
              <AppIcon name="file-plus" size={15} />
            </Button>
            <Button
              type="button"
              class="ws-tool"
              title={protectedPicked() ? t("editor.protectedAction") : t("editor.newFolder")}
              aria-label={t("editor.newFolder")}
              disabled={protectedPicked()}
              onClick={() => startAction("new-dir", picked())}
            >
              <AppIcon name="folder-plus" size={15} />
            </Button>
            <Text tag="span" class="ws-tool-gap" aria-hidden="true" />
            <Button
              type="button"
              class="ws-tool"
              title={protectedPicked() ? t("editor.protectedAction") : t("editor.rename")}
              aria-label={t("editor.rename")}
              disabled={!picked() || protectedPicked()}
              onClick={() => startAction("rename", picked())}
            >
              <AppIcon name="pencil" size={15} />
            </Button>
            <Button
              type="button"
              class="ws-tool"
              title={protectedPicked() ? t("editor.protectedAction") : t("editor.copy")}
              aria-label={t("editor.copy")}
              disabled={!picked() || protectedPicked()}
              onClick={() => startAction("copy", picked())}
            >
              <AppIcon name="copy" size={15} />
            </Button>
            <Button
              type="button"
              class="ws-tool"
              title={protectedPicked() ? t("editor.protectedAction") : t("common.delete")}
              aria-label={t("common.delete")}
              disabled={!picked() || protectedPicked()}
              onClick={() => startAction("delete", picked())}
            >
              <AppIcon name="trash" size={15} />
            </Button>
          </Box>
          <Show when={protectedPicked()}>
            <Text class="ws-tree-note" role="status">{t("editor.protectedAction")}</Text>
          </Show>
          <Show
            when={tree().length > 0}
            fallback={
              <Box class="pane-empty compact ws-tree-empty">
                <Text>{t("editor.emptyLead")}</Text>
                <ImportZipLink projectId={props.projectId} onError={onImportError} onImported={onImported} onImportStart={onImportStart} />
              </Box>
            }
          >
            <Box tag="ul" class="ws-tree">
              <For each={tree()}>
                {(node) => (
                  <TreeNode
                    node={node}
                    depth={0}
                    selected={selected()}
                    picked={picked()?.path ?? null}
                    onOpen={(p) => void openFile(p)}
                    onPick={setPicked}
                    onMenu={(n, x, y) => setMenu({ node: n, x, y })}
                    onAction={(a, n) => startAction(a, n)}
                  />
                )}
              </For>
            </Box>
          </Show>
        </Box>
        <Box
          class="ws-editor-split"
          role="separator"
          aria-orientation="vertical"
          aria-label={t("editor.resizeFileTreeAnd")}
          aria-valuemin={MIN_TREE_PCT}
          aria-valuemax={MAX_TREE_PCT}
          aria-valuenow={Math.round(treePct())}
          aria-hidden={!treeOpen()}
          tabindex={treeOpen() ? 0 : -1}
          onPointerDown={(e) => startTreeSplit(e)}
          onKeyDown={(e) => {
            if (!treeOpen()) return
            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return
            e.preventDefault()
            const delta = e.key === "ArrowLeft" ? -2 : 2
            const next = clampTreePct(treePct() + delta)
            setTreePct(next)
            persistTreePct(next)
          }}
        />
        <Box class="ws-code-pane">
          <Show
            when={selected()}
            fallback={
              <>
                <Box class="ws-code-toolbar">
                  <Text tag="span" class="ws-code-path">{t("editor.selectAFile")}</Text>
                  <Box class="ws-code-toolbar-right">
                    <ArchiveButton projectId={props.projectId} empty={countTreeFiles(tree()) === 0} onError={onImportError} onImported={onImported} onImportStart={onImportStart} />
                    <Button
                      type="button"
                      class="btn ghost compact ws-tree-toggle"
                      title={treeOpen() ? t("editor.hideFileTree") : t("editor.showFileTree")}
                      aria-label={treeOpen() ? t("editor.hideFileTree") : t("editor.showFileTree")}
                      aria-pressed={treeOpen()}
                      onClick={toggleTree}
                    >
                      <Show when={treeOpen()} fallback={<AppIcon name="panel-left-open" class="ws-tree-toggle-icon" />}>
                        <AppIcon name="panel-left-close" class="ws-tree-toggle-icon" />
                      </Show>
                    </Button>
                  </Box>
                </Box>
                <Show
                  when={countTreeFiles(tree()) === 0}
                  fallback={
                    <Box class="pane-empty">
                      <Text>{t("editor.selectAFileFrom")}</Text>
                    </Box>
                  }
                >
                  <Show
                    when={importStartedAt()}
                    fallback={
                      <ImportDropZone projectId={props.projectId} onError={onImportError} onImported={onImported} onImportStart={onImportStart} />
                    }
                  >
                    <Box class="pane-empty">
                      <WaitProgress
                        title={t("editor.zipImportTitle")}
                        step={importProgressText(setup(), t("editor.zipImportStep")).step}
                        detail={importProgressText(setup(), "").detail}
                        hint={t("editor.zipImportWaitHint")}
                        startedAt={importStartedAt() ?? Date.now()}
                      />
                    </Box>
                  </Show>
                </Show>
              </>
            }
          >
            {(path) => (
              <>
                <Box class="ws-code-toolbar">
                  <Text tag="span" class="ws-code-path" title={path()}>
                    {path()}
                    <Show when={dirty()}>
                      <Text tag="span" class="ws-dirty" title={t("editor.unsaved")}>
                        *
                      </Text>
                    </Show>
                  </Text>
                  <Box class="ws-code-toolbar-right">
                    <Show when={canPreview()}>
                      <Box class="ws-view-toggle" role="group" aria-label={t("projects.view")}>
                        <Button
                          type="button"
                          class="btn ghost compact"
                          classList={{ active: view() === "edit" }}
                          onClick={() => setView("edit")}
                        >
                          {t("common.edit")}
                        </Button>
                        <Button
                          type="button"
                          class="btn ghost compact"
                          classList={{ active: view() === "preview" }}
                          onClick={() => setView("preview")}
                        >
                          {t("editor.preview")}
                        </Button>
                      </Box>
                    </Show>
                    <ArchiveButton projectId={props.projectId} empty={countTreeFiles(tree()) === 0} onError={onImportError} onImported={onImported} onImportStart={onImportStart} />
                    <Button
                      type="button"
                      class="btn ghost compact ws-tree-toggle"
                      title={treeOpen() ? t("editor.hideFileTree") : t("editor.showFileTree")}
                      aria-label={treeOpen() ? t("editor.hideFileTree") : t("editor.showFileTree")}
                      aria-pressed={treeOpen()}
                      onClick={toggleTree}
                    >
                      <Show when={treeOpen()} fallback={<AppIcon name="panel-left-open" class="ws-tree-toggle-icon" />}>
                        <AppIcon name="panel-left-close" class="ws-tree-toggle-icon" />
                      </Show>
                    </Button>
                    <Button
                      type="button"
                      class="btn primary compact"
                      disabled={!dirty() || saving() || loading()}
                      title={t("editor.saveTitle")}
                      onClick={() => void save()}
                    >
                      {saving() ? t("common.saving") : t("common.save")}
                    </Button>
                  </Box>
                </Box>
                <Show
                  when={view() === "preview" && canPreview()}
                  fallback={
                    <CodeEditor
                      filePath={path()}
                      doc={draft()}
                      disabled={loading()}
                      onChange={onDraftInput}
                      onSave={() => void save()}
                    />
                  }
                >
                  <MarkdownView class="ws-md-preview chat-md" source={draft()} />
                </Show>
              </>
            )}
          </Show>
        </Box>
      </Box>
      <Show when={menu()}>
        {(m) => (
          <TreeMenu
            x={m().x}
            y={m().y}
            items={menuItems()}
            note={isProtectedPath(m().node.path) ? t("editor.protectedAction") : undefined}
            onPick={(action) => startAction(action, m().node)}
            onClose={() => setMenu(null)}
          />
        )}
      </Show>
      <Show when={op()}>
        {(o) => <FileOpDialog request={o().req} taken={taken()} onSubmit={o().run} onCancel={cancelOp} />}
      </Show>
    </Box>
  )
}

export default WorkspaceEditor
