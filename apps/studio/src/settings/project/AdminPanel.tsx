import { Show, createSignal, onCleanup, type JSX } from "solid-js"
import type { AdminPanelInfo } from "../../host/types"
import { api } from "../../api"
import { tset } from "../../i18n/settings"
import { Box, Checkbox, Label, Text } from "../../primitives"

/**
 * Project settings, the site mode and the admin panel (the host's ADR 0024). A headless site is shown read only: it
 * ships without its embedded /admin and is administered by a remote admin app over /api/v1. A full build on a Laravel
 * starter can turn its panel off and on at run time (the host restarts the running preview and published site).
 */
export default function AdminPanel(props: { projectId: string }): JSX.Element {
  const [info, setInfo] = createSignal<AdminPanelInfo | null>(null)
  const [error, setError] = createSignal("")
  const [notice, setNotice] = createSignal("")
  const [busy, setBusy] = createSignal(false)
  let disposed = false
  onCleanup(() => {
    disposed = true
  })

  const load = async () => {
    try {
      const v = await api.adminPanel(props.projectId)
      if (!disposed) setInfo(v)
    } catch (e) {
      if (!disposed) setError(e instanceof Error ? e.message : String(e))
    }
  }
  void load()

  const toggle = async (enabled: boolean) => {
    if (busy()) return
    setBusy(true)
    setError("")
    setNotice("")
    try {
      const v = await api.setAdminPanel(props.projectId, enabled)
      if (disposed) return
      setInfo(v)
      const what = [v.restarted?.preview ? tset("admin.restarted.preview") : "", v.restarted?.live ? tset("admin.restarted.live") : ""].filter(Boolean)
      const parts = [tset(enabled ? "admin.saved.on" : "admin.saved.off")]
      if (what.length > 0) parts.push(tset("admin.restarted", { what: what.join(", ") }))
      setNotice(parts.join(" "))
      const failed = v.restarted?.previewError ?? v.restarted?.liveError
      if (failed) setError(failed)
    } catch (e) {
      if (!disposed) setError(e instanceof Error ? e.message : tset("admin.failed"))
    } finally {
      if (!disposed) setBusy(false)
    }
  }

  return (
    <Show when={info()}>
      {(v) => (
        <Show when={v().mode === "headless" || v().canToggle}>
          <Box tag="section" class="settings-card" aria-labelledby="admin-panel-title" data-site-mode={v().mode}>
            <Text tag="h2" id="admin-panel-title" class="settings-card-title">{tset("admin.title")}</Text>
            <Show when={error()}>
              <Text class="form-error" role="alert" data-admin-error>{error()}</Text>
            </Show>
            <Show when={notice()}>
              <Text class="settings-notice" role="status" data-admin-notice>{notice()}</Text>
            </Show>
            <Show
              when={v().mode === "headless"}
              fallback={
                <>
                  <Text class="settings-card-sub">{tset("admin.mode.full")}</Text>
                  <Label class="settings-check">
                    <Checkbox
                      checked={v().adminEnabled}
                      disabled={busy()}
                      data-admin-toggle
                      onChange={(e) => void toggle(e.currentTarget.checked)}
                    />
                    <Text tag="span">{tset("admin.enabled")}</Text>
                  </Label>
                  <Text class="settings-card-sub">{tset("admin.lead")}</Text>
                </>
              }
            >
              <Text class="settings-card-sub" data-admin-headless>{tset("admin.mode.headless")}</Text>
              <Text class="settings-card-sub">{tset("admin.headlessLead", { preset: v().preset ?? "" })}</Text>
            </Show>
          </Box>
        </Show>
      )}
    </Show>
  )
}
