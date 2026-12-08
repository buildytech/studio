import { Show, createMemo, createSignal, onMount, type JSX } from "solid-js"
import { Portal } from "solid-js/web"
import { Box, Button, Form, Input, Label, Text } from "../primitives"
import { t } from "../i18n"
import { validateOpPath, type FileOpRequest } from "./file-ops"

export type FileOpDialogProps = {
  request: FileOpRequest
  /** Every path in the loaded tree (a hint for "already exists"). */
  taken: ReadonlySet<string>
  /** Runs the operation; a rejection's message is shown in the dialog and keeps it open. `value` is the checked path ("" for delete and discard). */
  onSubmit: (value: string) => Promise<void>
  onCancel: () => void
}

function titleKey(req: FileOpRequest) {
  switch (req.kind) {
    case "create":
      return req.type === "dir" ? "editor.createDirTitle" : "editor.createFileTitle"
    case "rename":
      return "editor.renameTitle"
    case "copy":
      return "editor.copyTitle"
    case "delete":
      return req.isDir ? "editor.deleteDirTitle" : "editor.deleteFileTitle"
    case "discard":
      return "editor.discardTitle"
  }
}

function actionKey(req: FileOpRequest) {
  switch (req.kind) {
    case "create":
      return "editor.createAction"
    case "rename":
      return "editor.renameAction"
    case "copy":
      return "editor.copyAction"
    case "delete":
      return "common.delete"
    case "discard":
      return "editor.discardAction"
  }
}

function lead(req: FileOpRequest): string {
  switch (req.kind) {
    case "rename":
      return t("editor.renameLead", { path: req.path })
    case "copy":
      return t("editor.copyLead", { path: req.path })
    case "delete":
      return t(req.isDir ? "editor.deleteDirLead" : "editor.deleteFileLead", { path: req.path })
    case "discard":
      return t("editor.discardLead", { path: req.path })
    case "create":
      return ""
  }
}

/** One modal for the editor's file operations: a path field (create, rename or move, copy) or a confirmation (delete, discard). */
export function FileOpDialog(props: FileOpDialogProps): JSX.Element {
  const req = props.request
  const hasField = req.kind === "create" || req.kind === "rename" || req.kind === "copy"
  const initial = req.kind === "create" || req.kind === "copy" ? req.initial : req.kind === "rename" ? req.path : ""
  const [value, setValue] = createSignal(initial)
  const [busy, setBusy] = createSignal(false)
  const [failure, setFailure] = createSignal("")
  const [touched, setTouched] = createSignal(false)
  let input: HTMLInputElement | undefined

  const checked = createMemo(() => (hasField ? validateOpPath(req, value(), props.taken) : { path: "" }))
  const problem = () => {
    const c = checked()
    return "error" in c ? t(c.error) : ""
  }
  const showProblem = () => (touched() || value() !== initial) && problem() !== ""

  onMount(() => {
    if (!input) return
    input.focus()
    // Rename selects the name part, the rest of the path stays; the others put the caret at the end.
    if (req.kind === "rename") {
      const name = req.path.slice(req.path.lastIndexOf("/") + 1)
      const start = req.path.length - name.length
      const dot = name.lastIndexOf(".")
      input.setSelectionRange(start, dot > 0 ? start + dot : req.path.length)
    } else {
      input.setSelectionRange(initial.length, initial.length)
    }
  })

  const submit = async (e: Event) => {
    e.preventDefault()
    setTouched(true)
    const c = checked()
    if (busy() || "error" in c) return
    setBusy(true)
    setFailure("")
    try {
      await props.onSubmit(c.path)
    } catch (cause) {
      setFailure(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(false)
    }
  }

  const destructive = req.kind === "delete" || req.kind === "discard"

  return (
    <Portal>
    <Box
      class="modal-backdrop"
      role="presentation"
      onClick={() => !busy() && props.onCancel()}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !busy()) props.onCancel()
      }}
    >
      <Box
        class="modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="file-op-title"
        onClick={(e) => e.stopPropagation()}
      >
        <Text tag="h2" id="file-op-title" class="modal-title">
          {t(titleKey(req))}
        </Text>
        <Show when={lead(req)}>
          <Text class="modal-copy">{lead(req)}</Text>
        </Show>
        <Show when={req.kind === "delete" && req.unsavedInside}>
          <Text class="modal-copy">{t("editor.deleteUnsaved")}</Text>
        </Show>
        <Form class="modal-form" onSubmit={(e) => void submit(e)}>
          <Show when={hasField}>
            <Label class="field">
              {t("editor.pathLabel")}
              <Input
                class="input"
                ref={input}
                value={value()}
                onInput={(e) => {
                  setValue(e.currentTarget.value)
                  setFailure("")
                }}
                onBlur={() => setTouched(true)}
                aria-invalid={showProblem()}
                aria-describedby="file-op-hint"
                autocomplete="off"
                spellcheck={false}
              />
            </Label>
            <Text tag="p" id="file-op-hint" class="modal-copy file-op-hint">
              {showProblem() ? problem() : t("editor.pathHint")}
            </Text>
          </Show>
          <Show when={failure()}>
            <Text class="form-error" role="alert">
              {failure()}
            </Text>
          </Show>
          <Box class="modal-actions">
            <Button class="btn ghost" type="button" disabled={busy()} onClick={() => props.onCancel()}>
              {req.kind === "discard" ? t("editor.keepEditing") : t("common.cancel")}
            </Button>
            <Button class={destructive ? "btn danger" : "btn primary"} type="submit" disabled={busy() || (hasField && "error" in checked())}>
              {busy() ? t("editor.working") : t(actionKey(req))}
            </Button>
          </Box>
        </Form>
      </Box>
    </Box>
    </Portal>
  )
}
