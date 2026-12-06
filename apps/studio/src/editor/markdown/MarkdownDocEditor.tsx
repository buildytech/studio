import { Show, createEffect, createSignal, type JSX } from "solid-js"
import { CodeEditor } from "../../vendor-ui/codemirror/CodeEditor"
import { MarkdownView } from "../../vendor-ui/MarkdownView"
import { Box, Button, Text } from "../../primitives"
import { t } from "../../i18n"

export type MarkdownDocView = "edit" | "preview"

export type MarkdownDocEditorProps = {
  /** Shown in the toolbar and drives the language mode; Markdown files (.md, .mdc, .markdown) get the preview toggle. */
  path: string
  /** Optional label instead of the path (e.g. the file's display name). */
  title?: string
  value: string
  dirty?: boolean
  disabled?: boolean
  saving?: boolean
  onChange: (value: string) => void
  onSave?: () => void
  /** Extra toolbar items before the view toggle and Save (badges, actions of the host screen). */
  toolbar?: JSX.Element
  /** Starting view; the toggle keeps the choice while the component lives. */
  view?: MarkdownDocView
}

export function canPreviewMarkdown(path: string): boolean {
  return /\.(md|mdx|mdc|markdown)$/i.test(path)
}

/**
 * One document with its toolbar: the path and dirty mark, Edit / Preview for Markdown (GFM + Mermaid, the chat's
 * pipeline), Save with Ctrl/Cmd+S. CodeMirror does the editing. Used by the Harness section and meant for the Pages
 * section next; the Editor's workspace keeps its own toolbar (tree toggle, ZIP) around the same two views.
 */
export function MarkdownDocEditor(props: MarkdownDocEditorProps): JSX.Element {
  const [view, setView] = createSignal<MarkdownDocView>(props.view ?? "edit")
  const preview = () => canPreviewMarkdown(props.path)
  createEffect(() => {
    if (!preview() && view() === "preview") setView("edit")
  })

  return (
    <Box class="ws-code-pane md-doc-editor">
      <Box class="ws-code-toolbar">
        <Text tag="span" class="ws-code-path" title={props.path}>
          {props.title ?? props.path}
          <Show when={props.dirty}>
            <Text tag="span" class="ws-dirty" title={t("editor.unsaved")}>
              *
            </Text>
          </Show>
        </Text>
        <Box class="ws-code-toolbar-right">
          {props.toolbar}
          <Show when={preview()}>
            <Box class="ws-view-toggle" role="group" aria-label={t("projects.view")}>
              <Button
                type="button"
                class="btn ghost compact"
                classList={{ active: view() === "edit" }}
                aria-pressed={view() === "edit"}
                onClick={() => setView("edit")}
              >
                {t("common.edit")}
              </Button>
              <Button
                type="button"
                class="btn ghost compact"
                classList={{ active: view() === "preview" }}
                aria-pressed={view() === "preview"}
                onClick={() => setView("preview")}
              >
                {t("editor.preview")}
              </Button>
            </Box>
          </Show>
          <Show when={props.onSave}>
            <Button
              type="button"
              class="btn primary compact"
              disabled={!props.dirty || props.saving || props.disabled}
              title={t("editor.saveTitle")}
              onClick={() => props.onSave?.()}
            >
              {props.saving ? t("common.saving") : t("common.save")}
            </Button>
          </Show>
        </Box>
      </Box>
      <Show
        when={view() === "preview" && preview()}
        fallback={
          <CodeEditor
            filePath={props.path}
            doc={props.value}
            disabled={props.disabled}
            onChange={props.onChange}
            onSave={() => props.onSave?.()}
          />
        }
      >
        <MarkdownView class="ws-md-preview chat-md" source={props.value} />
      </Show>
    </Box>
  )
}
