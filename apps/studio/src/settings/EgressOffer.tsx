import { Show, createSignal, type JSX } from "solid-js"
import { ApiError } from "../chat/banner"
import { api } from "../api"
import { tset } from "../i18n/settings"
import { Box, Button, Text } from "../primitives"
import type { EgressNeed } from "./git-accounts"

/** The commands for the host's root shell, when the desktop app cannot apply the change itself. */
export function manualEgressCommands(hosts: string[]): string {
  return [...hosts.map((h) => `echo ${h} >> /etc/vibechat/egress.domains`), "/usr/local/sbin/vibechat-egress"].join("\n")
}

/**
 * "Allow <hosts> in egress" (ADR 0026 in vibechat-desktop): shown when the server reports that the container's egress
 * allowlist refused a provider. In the desktop app the app adds the hosts on the host as root with its admin key,
 * after a native confirmation the page cannot click. Elsewhere (a browser on the server) it shows the commands.
 */
export function EgressOffer(props: { need: EgressNeed; onAllowed?: () => void }): JSX.Element {
  const [busy, setBusy] = createSignal(false)
  const [state, setState] = createSignal<"idle" | "allowed" | "cancelled" | "manual">("idle")
  const [problem, setProblem] = createSignal("")
  const [manual, setManual] = createSignal("")
  const hosts = () => props.need.hosts.join(", ")

  const allow = async () => {
    if (busy()) return
    setBusy(true)
    setProblem("")
    try {
      const r = await api.desktopEgressAllow({ hosts: props.need.hosts, reason: props.need.reason })
      if (r.cancelled) setState("cancelled")
      else if (!r.available || r.problem) {
        setManual(r.manual || manualEgressCommands(props.need.hosts))
        setProblem(r.problem ?? "")
        setState("manual")
      } else {
        setState("allowed")
        props.onAllowed?.()
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        setManual(manualEgressCommands(props.need.hosts))
        setState("manual")
      } else {
        setProblem(e instanceof Error ? e.message : String(e))
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Box class="settings-card" data-egress-offer={props.need.reason}>
      <Text class="settings-card-sub">{tset("egress.blocked", { hosts: hosts() })}</Text>
      <Show when={state() === "idle" || state() === "cancelled"}>
        <Box class="settings-actions">
          <Button class="btn" type="button" disabled={busy()} data-egress-allow onClick={() => void allow()}>
            {tset("egress.allow", { hosts: hosts() })}
          </Button>
        </Box>
        <Text class="settings-card-sub">{tset("egress.confirmNote")}</Text>
      </Show>
      <Show when={state() === "cancelled"}>
        <Text class="settings-card-sub" role="status" data-egress-cancelled>{tset("egress.cancelled")}</Text>
      </Show>
      <Show when={state() === "allowed"}>
        <Text class="settings-notice" role="status" data-egress-allowed>{tset("egress.allowed", { hosts: hosts() })}</Text>
      </Show>
      <Show when={state() === "manual"}>
        <Text class="settings-card-sub">{tset("egress.manual")}</Text>
        <Text tag="pre" class="mono" data-egress-manual>{manual()}</Text>
      </Show>
      <Show when={problem()}>
        <Text class="form-error" role="alert" data-egress-problem>{problem()}</Text>
      </Show>
    </Box>
  )
}
