import { For, Show, createResource, createSignal, type JSX } from "solid-js"
import { api } from "../../api"
import type { ManagedBackup } from "../../host/types"
import { tset, type SettingsKey } from "../../i18n/settings"
import { Box, Button, Checkbox, Input, Label, Link, Text } from "../../primitives"

/**
 * Project settings > Managed mode > Data (the host's ADR 0017, phase 7): dumps of the site's PostgreSQL database and
 * images, kept on the server; dump now, download, import, restore, and reset to the starter's demo data. Replaces the
 * Preview's SQLite reset for a managed project.
 */

export function backupSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export function reasonLabel(reason: string): string {
  return ["manual", "reset", "before-restore", "import"].includes(reason) ? tset(`managed.data.reason.${reason}` as SettingsKey) : reason
}

export default function ManagedData(props: { projectId: string }): JSX.Element {
  const [tick, setTick] = createSignal(0)
  const [list] = createResource(tick, () => api.managedBackups(props.projectId).catch(() => ({ keep: 5, backups: [] as ManagedBackup[] })))
  const [busy, setBusy] = createSignal("")
  const [error, setError] = createSignal("")
  const [notice, setNotice] = createSignal("")
  const [confirm, setConfirm] = createSignal("")
  const [agreeReset, setAgreeReset] = createSignal(false)

  const run = async (what: string, fn: () => Promise<string>) => {
    setBusy(what)
    setError("")
    setNotice("")
    try {
      setNotice(await fn())
    } catch (e) {
      setError(tset("managed.data.failed", { error: e instanceof Error ? e.message : String(e) }))
    } finally {
      setBusy("")
      setConfirm("")
      setTick((n) => n + 1)
    }
  }
  const after = (r: { restartError?: string }, text: string) => (r.restartError ? `${text} ${tset("managed.data.restartError", { error: r.restartError })}` : text)

  return (
    <Box tag="section" class="settings-card" aria-labelledby="managed-data-title" data-managed-data>
      <Text tag="h2" id="managed-data-title" class="settings-card-title">{tset("managed.data.title")}</Text>
      <Text class="settings-card-sub">{tset("managed.data.lead", { keep: list()?.keep ?? 5 })}</Text>
      <Show when={error()}><Text class="form-error" role="alert">{error()}</Text></Show>
      <Show when={notice()}><Text class="settings-card-sub" role="status" data-managed-data-notice>{notice()}</Text></Show>
      <Box class="settings-actions">
        <Button class="btn" type="button" disabled={busy() !== ""} data-managed-backup
          onClick={() => void run("backup", async () => { await api.createManagedBackup(props.projectId); return "" })}>
          {busy() === "backup" ? tset("managed.data.backingUp") : tset("managed.data.backup")}
        </Button>
        <Label class="btn ghost managed-file-pick">
          <Text tag="span">{busy() === "import" ? tset("managed.data.importing") : tset("managed.data.import")}</Text>
          <Input class="managed-file" type="file" accept=".gz,.tgz,application/gzip" disabled={busy() !== ""} data-managed-import
            onChange={(e) => {
              const f = e.currentTarget.files?.[0]
              e.currentTarget.value = ""
              if (f) void run("import", async () => { await api.importManagedBackup(props.projectId, f); return "" })
            }} />
        </Label>
      </Box>
      <Show when={(list()?.backups ?? []).length > 0} fallback={<Show when={!list.loading}><Text class="settings-card-sub">{tset("managed.data.empty")}</Text></Show>}>
        <Box tag="ul" class="managed-backups">
          <For each={list()!.backups}>
            {(b) => (
              <Box tag="li" class="managed-backup" data-managed-backup-id={b.id}>
                <Text tag="span" class="settings-card-sub">
                  {tset("managed.data.item", { when: new Date(b.createdAt).toLocaleString(), reason: reasonLabel(b.reason), rows: b.rows, media: b.media, size: backupSize(b.bytes) })}
                </Text>
                <Box class="settings-actions">
                  <Link class="btn ghost" href={api.managedBackupUrl(props.projectId, b.id)} download="">{tset("managed.data.download")}</Link>
                  <Show when={confirm() === b.id} fallback={
                    <Button class="btn ghost" type="button" disabled={busy() !== ""} onClick={() => setConfirm(b.id)} data-managed-restore={b.id}>
                      {tset("managed.data.restore")}
                    </Button>
                  }>
                    <Text tag="span" class="settings-card-sub">{tset("managed.data.restoreConfirm", { backup: b.id })}</Text>
                    <Button class="btn" type="button" disabled={busy() !== ""} data-managed-restore-confirm
                      onClick={() => void run("restore", async () => {
                        const r = await api.restoreManagedBackup(props.projectId, b.id)
                        return after(r, tset("managed.data.restoreDone", { rows: r.rows ?? 0, from: b.id, backup: r.backup.id }))
                      })}>
                      {tset("managed.data.restore")}
                    </Button>
                    <Button class="btn ghost" type="button" onClick={() => setConfirm("")}>{tset("managed.data.cancel")}</Button>
                  </Show>
                </Box>
              </Box>
            )}
          </For>
        </Box>
      </Show>
      <Label class="settings-check">
        <Checkbox checked={agreeReset()} disabled={busy() !== ""} data-managed-agree-reset onChange={(e) => setAgreeReset(e.currentTarget.checked)} />
        <Text tag="span">{tset("managed.data.resetAgree")}</Text>
      </Label>
      <Box class="settings-actions">
        <Button class="btn ghost" type="button" disabled={busy() !== "" || !agreeReset()} data-managed-reset
          onClick={() => void run("reset", async () => {
            const r = await api.resetManagedData(props.projectId)
            setAgreeReset(false)
            return after(r, tset("managed.data.resetDone", { removed: r.removed ?? 0, backup: r.backup.id }))
          })}>
          {tset("managed.data.reset")}
        </Button>
      </Box>
    </Box>
  )
}
