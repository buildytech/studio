import { Show, createSignal, onCleanup, onMount, type JSX } from "solid-js"
import type { DesktopAdminKey, DesktopAdminKeyExport, DesktopConnection, DesktopUpdate, HostDiagnostics } from "@buildy/agent-contract"
import { ApiError } from "./chat/banner"
import { useHost } from "./host/context"
import { t } from "./i18n"
import { th } from "./i18n/help"
import { Box, Button, Text } from "./primitives"
import { EditionCard } from "./edition/EditionCard"
import { DomainCard } from "./domain/DomainCard"
import { adminKeyActions, diagnosticsShown, saveReport, updateCanRun, updateCommand, updateShown } from "./server-tools"

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e))

/**
 * Settings > Server (and the start screen): Update now (ADR 0007 in vibechat-desktop: the official updater, no root
 * for the service user), the server's admin key (ADR 0006) and the diagnostics without SSH. Lazy: its words are in
 * the help dictionary.
 */
export default function ServerTools(props: { conn: DesktopConnection | null }): JSX.Element {
  return (
    <>
      <Show when={updateShown(props.conn)}>
        <UpdateCard conn={props.conn} />
      </Show>
      <Show when={props.conn?.target}>
        <AdminKeyCard conn={props.conn!} />
        <EditionCard />
        <DomainCard />
      </Show>
      <Show when={diagnosticsShown(props.conn)}>
        <DiagnosticsCard />
      </Show>
    </>
  )
}

function UpdateCard(props: { conn: DesktopConnection | null }): JSX.Element {
  const host = useHost()
  const [st, setSt] = createSignal<DesktopUpdate | null>(
    props.conn === null ? { supported: false, command: updateCommand(null) } : null,
  )
  const [confirm, setConfirm] = createSignal(false)
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal("")
  let poll: ReturnType<typeof setInterval> | undefined

  const stop = () => {
    if (poll !== undefined) {
      clearInterval(poll)
      poll = undefined
    }
  }
  const terminal = (u: DesktopUpdate | null) =>
    !u || u.supported === false || u.state === "up_to_date" || u.state === "installed" || u.state === "failed"
  const apply = (u: DesktopUpdate) => {
    setSt(u)
    if (terminal(u)) stop()
  }
  const refresh = async () => {
    if (typeof host.desktopUpdateStatus !== "function") return
    try {
      apply(await host.desktopUpdateStatus())
    } catch (e) {
      if (e instanceof ApiError && (e.status === 404 || e.status === 501)) {
        apply({ supported: false, command: updateCommand(null) })
        return
      }
      if (st()?.state === "requested" || st()?.state === "running") return
      setError(errText(e))
    }
  }
  onMount(() => {
    if (props.conn !== null) void refresh()
  })
  onCleanup(stop)

  const start = () => {
    void (async () => {
      if (busy() || typeof host.desktopUpdateNow !== "function") return
      setBusy(true)
      setError("")
      setConfirm(false)
      try {
        const u = await host.desktopUpdateNow()
        apply(u)
        if (!terminal(u)) {
          stop()
          void refresh()
          poll = setInterval(() => void refresh(), 1500)
        }
      } catch (e) {
        if (e instanceof ApiError && (e.status === 404 || e.status === 501)) {
          apply({ supported: false, command: updateCommand(null) })
        } else {
          setError(errText(e))
        }
      } finally {
        setBusy(false)
      }
    })()
  }

  const statusText = () => {
    const u = st()
    if (!u?.state) return ""
    if (u.state === "requested") return th("updateNow.requested")
    if (u.state === "running") return th("updateNow.running")
    if (u.state === "up_to_date") return th("updateNow.upToDate", { current: u.current ?? u.latest ?? "" })
    if (u.state === "installed") return th("updateNow.installed", { version: u.serverVersion ?? u.installed ?? "" })
    if (u.state === "failed") return th("updateNow.failed", { error: u.error ?? "" })
    return ""
  }
  const showCommand = () => props.conn === null || st()?.supported === false
  const canRun = () => updateCanRun(st(), props.conn) || (props.conn?.mode === "remote" && st() === null)

  return (
    <Box tag="section" class="settings-card" data-update={st()?.supported === false ? "unavailable" : (st()?.state ?? "idle")}>
      <Text tag="h2" class="settings-card-title">{th("updateNow.title")}</Text>
      <Text class="settings-card-sub">{th("updateNow.lead")}</Text>
      <Show when={props.conn?.serverOutdated}>
        <Text class="form-error" data-update-outdated>{t("server.outdated")}</Text>
      </Show>
      <Show when={error()}>
        <Text class="form-error settings-banner" role="alert">{error()}</Text>
      </Show>
      <Show when={statusText()}>
        <Text class="settings-card-sub" role="status" data-update-status={st()?.state}>{statusText()}</Text>
      </Show>
      <Show when={showCommand()}>
        <Text class="settings-card-sub">{props.conn === null ? th("updateNow.browser") : th("updateNow.unavailable")}</Text>
        <Text tag="pre" class="settings-code" data-update-command>{updateCommand(st())}</Text>
        <Text class="settings-card-sub">{th("updateNow.commandHint")}</Text>
      </Show>
      <Show when={confirm()}>
        <Text class="settings-card-sub" data-update-ask>{th("updateNow.confirm")}</Text>
      </Show>
      <Box class="settings-actions">
        <Show when={canRun() && !confirm()}>
          <Button class="btn primary" type="button" disabled={busy()} data-update-now
            onClick={() => setConfirm(true)}>
            {busy() ? th("updateNow.working") : th("updateNow.button")}
          </Button>
        </Show>
        <Show when={confirm()}>
          <Button class="btn primary" type="button" disabled={busy()} data-update-yes
            onClick={() => start()}>
            {th("updateNow.yes")}
          </Button>
          <Button class="btn ghost" type="button" disabled={busy()} data-update-no
            onClick={() => setConfirm(false)}>
            {th("updateNow.no")}
          </Button>
        </Show>
      </Box>
    </Box>
  )
}

function AdminKeyCard(props: { conn: DesktopConnection }): JSX.Element {
  const host = useHost()
  const [key, setKey] = createSignal<DesktopAdminKey | null>(null)
  const [busy, setBusy] = createSignal("")
  const [error, setError] = createSignal("")
  const [exported, setExported] = createSignal<DesktopAdminKeyExport | null>(null)

  void host
    .desktopAdminKey()
    .then(setKey)
    .catch((e) => {
      // 404: not in the desktop app (a browser tab) — the card stays empty.
      if (!(e instanceof ApiError && e.status === 404)) setError(errText(e))
    })

  const run = async (what: string, op: () => Promise<unknown>) => {
    if (busy()) return
    setBusy(what)
    setError("")
    try {
      await op()
    } catch (e) {
      setError(errText(e))
    } finally {
      setBusy("")
    }
  }
  const actions = () => adminKeyActions(key(), props.conn)

  return (
    <Show when={key()}>
      {(k) => (
        <Box tag="section" class="settings-card" data-admin-key={k().state}>
          <Text tag="h2" class="settings-card-title">{th("admin.title")}</Text>
          <Text class="settings-card-sub">{th("admin.lead")}</Text>
          <Show when={error() || k().problem}>
            <Text class="form-error settings-banner" role="alert">{error() || k().problem}</Text>
          </Show>
          <Show when={k().state === "none"}>
            <Text class="settings-card-sub">{actions().create ? th("admin.none") : th("admin.noneLocal")}</Text>
          </Show>
          <Show when={k().state === "ready"}>
            <Text class="settings-card-sub">
              {th("admin.ready")}
              <Show when={k().source === "wizard"}>{" "}{th("admin.readyWizard")}</Show>
            </Text>
          </Show>
          <Show when={k().state !== "none"}>
            <Show when={k().fingerprint}>
              <Text class="settings-masked">
                {th("admin.fingerprint")} <Text tag="code">{k().fingerprint}</Text>
              </Text>
            </Show>
            <Text class="settings-card-sub">
              {k().checkedAt ? th("admin.checkedAt", { when: new Date(k().checkedAt!).toLocaleString() }) : th("admin.unchecked")}
            </Text>
          </Show>
          <Show when={actions().console}>
            <Text class="settings-card-sub">{th("admin.added")}</Text>
            <Text tag="pre" class="settings-code" data-admin-console>{k().consoleCommand}</Text>
            <Text class="settings-card-sub">{th("admin.addedCheck")}</Text>
          </Show>
          <Show when={actions().exportKey}>
            <Text class="settings-card-sub">{th("admin.exportWarn")}</Text>
          </Show>
          <Show when={exported()}>
            {(x) => (
              <Show when={x().saved} fallback={<Text class="settings-card-sub">{th("admin.exportCanceled")}</Text>}>
                <Text class="settings-card-sub" role="status">{th("admin.exported", { file: x().file ?? "" })}</Text>
                <Text tag="pre" class="settings-code" data-admin-ssh>{x().sshCommand}</Text>
              </Show>
            )}
          </Show>
          <Box class="settings-actions">
            <Show when={actions().create}>
              <Button class="btn primary" type="button" disabled={!!busy()} data-admin-create
                onClick={() => void run("create", async () => setKey(await host.desktopAdminKeyCreate()))}>
                {th("admin.create")}
              </Button>
            </Show>
            <Show when={actions().check}>
              <Button class="btn ghost" type="button" disabled={!!busy()} data-admin-check
                onClick={() => void run("check", async () => setKey(await host.desktopAdminKeyCheck()))}>
                {busy() === "check" ? th("admin.checking") : th("admin.check")}
              </Button>
            </Show>
            <Show when={actions().exportKey}>
              <Button class="btn ghost" type="button" disabled={!!busy()} data-admin-export
                onClick={() => void run("export", async () => setExported(await host.desktopAdminKeyExport()))}>
                {th("admin.export")}
              </Button>
            </Show>
          </Box>
        </Box>
      )}
    </Show>
  )
}

function DiagnosticsCard(): JSX.Element {
  const host = useHost()
  const [out, setOut] = createSignal<HostDiagnostics | null>(null)
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal("")
  const [notice, setNotice] = createSignal("")

  const run = async (op: () => Promise<unknown>) => {
    if (busy()) return
    setBusy(true)
    setError("")
    setNotice("")
    try {
      await op()
    } catch (e) {
      setError(errText(e))
    } finally {
      setBusy(false)
    }
  }
  const lines = (d: HostDiagnostics) => (d.text ? d.text.split("\n").length : 0)

  return (
    <Box tag="section" class="settings-card" data-diagnostics>
      <Text tag="h2" class="settings-card-title">{th("diag.title")}</Text>
      <Text class="settings-card-sub">{th("diag.lead")}</Text>
      <Show when={error()}>
        <Text class="form-error settings-banner" role="alert">{error()}</Text>
      </Show>
      <Box class="settings-actions">
        <Button class="btn ghost" type="button" disabled={busy()} data-diag="logs"
          onClick={() => void run(async () => setOut(await host.hostDiagnosticsLogs()))}>
          {th("diag.logs")}
        </Button>
        <Button class="btn ghost" type="button" disabled={busy()} data-diag="doctor"
          onClick={() => void run(async () => setOut(await host.hostDiagnosticsDoctor()))}>
          {th("diag.doctor")}
        </Button>
        <Button class="btn ghost" type="button" disabled={busy()} data-diag="report"
          onClick={() =>
            void run(async () => {
              const r = await saveReport(host, (u) => location.assign(u))
              if (r.kind === "saved") setNotice(th("diag.reportSaved", { file: r.file ?? "" }))
            })
          }>
          {th("diag.report")}
        </Button>
      </Box>
      <Text class="settings-card-sub">{th("diag.reportHint")}</Text>
      <Show when={busy()}>
        <Text class="settings-card-sub" role="status">{th("diag.loading")}</Text>
      </Show>
      <Show when={notice()}>
        <Text class="settings-card-sub" role="status">{notice()}</Text>
      </Show>
      <Show when={out()}>
        {(d) => (
          <>
            <Text class="settings-card-sub">
              {d().kind === "logs"
                ? d().source === "journal"
                  ? th("diag.sourceJournal", { lines: lines(d()) })
                  : th("diag.sourceMemory")
                : d().ok
                  ? th("diag.doctorOk")
                  : th("diag.doctorFail")}
            </Text>
            <Text tag="pre" class="settings-code settings-log" data-diag-out={d().kind}>{d().text}</Text>
          </>
        )}
      </Show>
    </Box>
  )
}
