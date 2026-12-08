import { Show, createMemo, createSignal, onMount, type JSX } from "solid-js"
import { Portal } from "solid-js/web"
import { Box, Button, Text } from "../../primitives"
import { tprev } from "../../i18n/preview"
import { backupTime, dataOutcome, latestBackup, seedKey, type PreviewDataMode, type PreviewDataOutcome } from "../../preview-data"
import type { PreviewDataInfo, PreviewDataResult } from "../../host/types"
import "./preview-data.css"

export type PreviewDataDialogProps = {
  load: () => Promise<PreviewDataInfo>
  run: (mode: PreviewDataMode) => Promise<PreviewDataResult>
  /** The action finished and the host restarted (or tried to restart) the preview: the panel follows the new start. */
  onDone: (result: PreviewDataResult) => void
  onClose: () => void
  /** Where the dialog layer mounts (default document.body, above the panels and the chat); tests pass their host. */
  mount?: Node
}

/**
 * The confirm of "Reset preview data" (destructive): what happens, what is lost, the backups kept, and one switch to
 * restore the latest backup instead. After the action it says what was done and where the backup is.
 */
export function PreviewDataDialog(props: PreviewDataDialogProps): JSX.Element {
  const [info, setInfo] = createSignal<PreviewDataInfo | null>(null)
  const [loading, setLoading] = createSignal(true)
  const [mode, setMode] = createSignal<PreviewDataMode>("reset")
  const [busy, setBusy] = createSignal(false)
  const [failure, setFailure] = createSignal("")
  const [outcome, setOutcome] = createSignal<PreviewDataOutcome | null>(null)

  const latest = createMemo(() => latestBackup(info()))
  const seed = () => seedKey(info()?.kind)
  const latestTime = () => backupTime(latest()?.createdAt ?? "")

  onMount(() => {
    void props
      .load()
      .then((next) => setInfo(next))
      .catch((cause) => setFailure(tprev("data.failed", { error: cause instanceof Error ? cause.message : String(cause) })))
      .finally(() => setLoading(false))
  })

  const run = async () => {
    if (busy() || loading()) return
    setBusy(true)
    setFailure("")
    try {
      const result = await props.run(mode())
      setOutcome(dataOutcome(result))
      props.onDone(result)
    } catch (cause) {
      setFailure(tprev("data.failed", { error: cause instanceof Error ? cause.message : String(cause) }))
    } finally {
      setBusy(false)
    }
  }

  const canRun = () => !loading() && !(mode() === "reset" && info()?.tooLarge) && !(mode() === "restore" && !latest())

  return (
    <Portal mount={props.mount}>
    <Box
      class="modal-backdrop"
      role="presentation"
      onClick={() => !busy() && props.onClose()}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !busy()) props.onClose()
      }}
    >
      <Box class="modal-card preview-data-card" role="dialog" aria-modal="true" aria-labelledby="preview-data-title" onClick={(e) => e.stopPropagation()}>
        <Text tag="h2" id="preview-data-title" class="modal-title">
          {mode() === "restore" ? tprev("data.titleRestore") : tprev("data.title")}
        </Text>
        <Show
          when={outcome()}
          fallback={
            <>
              <Show
                when={mode() === "reset"}
                fallback={<Text class="modal-copy">{tprev("data.restoreLead", { time: latestTime() })}</Text>}
              >
                <Text class="modal-copy">{tprev("data.lead")}</Text>
                <Text class="modal-copy">{tprev("data.steps")}</Text>
                <Text class="modal-copy preview-data-warn" data-destructive>{tprev("data.warn")}</Text>
                <Show when={seed()}>
                  <Text class="modal-copy">{tprev(seed() as "data.seed.pocketbase")}</Text>
                </Show>
                <Show when={info()?.hasData === false}>
                  <Text class="modal-copy">{tprev("data.noData")}</Text>
                </Show>
                <Show when={info()?.tooLarge}>
                  <Text class="modal-copy form-error" role="alert">{tprev("data.tooLarge")}</Text>
                </Show>
              </Show>
              <Text class="modal-copy preview-data-backups">
                {loading()
                  ? tprev("data.loading")
                  : latest()
                    ? `${tprev("data.latest", { time: latestTime() })} ${tprev("data.backups", { count: info()?.backups?.length ?? 0 })}`
                    : tprev("data.backupsNone")}
              </Text>
              <Show when={failure()}>
                <Text class="form-error" role="alert">{failure()}</Text>
              </Show>
              <Box class="modal-actions">
                <Show when={latest()}>
                  <Button class="btn ghost" type="button" disabled={busy()} onClick={() => setMode(mode() === "reset" ? "restore" : "reset")}>
                    {mode() === "reset" ? tprev("data.restore") : tprev("data.useReset")}
                  </Button>
                </Show>
                <Button class="btn ghost" type="button" disabled={busy()} onClick={() => props.onClose()}>
                  {tprev("data.close")}
                </Button>
                <Button
                  class={mode() === "reset" ? "btn danger" : "btn primary"}
                  type="button"
                  disabled={busy() || !canRun()}
                  onClick={() => void run()}
                  data-preview-data-run={mode()}
                >
                  {busy() ? tprev("data.working") : mode() === "reset" ? tprev("data.reset") : tprev("data.restoreAction")}
                </Button>
              </Box>
            </>
          }
        >
          {(done) => (
            <>
              <Text class="modal-copy" role="status" data-preview-data-done>
                {done().message === "data.restartFailed" ? tprev("data.restartFailed", { error: done().restartError ?? "" }) : tprev(done().message)}
              </Text>
              <Show when={done().backupId}>
                <Text class="modal-copy">{tprev("data.doneBackup", { id: done().backupId ?? "" })}</Text>
              </Show>
              <Show when={done().noBackup}>
                <Text class="modal-copy">{tprev("data.noBackup")}</Text>
              </Show>
              <Box class="modal-actions">
                <Button class="btn primary" type="button" onClick={() => props.onClose()}>
                  {tprev("data.close")}
                </Button>
              </Box>
            </>
          )}
        </Show>
      </Box>
    </Box>
    </Portal>
  )
}
