import { For, Show, createResource, createSignal, type JSX } from "solid-js"
import { t } from "../../i18n"
import { tset } from "../../i18n/settings"
import { Box, Button, Image, Input, Text } from "../../primitives"
import { authStatus, logout, qrDataUrl, revokeAllSessions, safeNext, totpDisable, totpEnable, totpSetup, type TotpSetup } from "../../auth-session"

/** Security (browser sign-in of a private-browser server): sign out, end every session, the optional second factor. */
export default function Security(): JSX.Element {
  const [status, { refetch }] = createResource(authStatus)
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal("")
  const [setup, setSetup] = createSignal<TotpSetup | null>(null)
  const [code, setCode] = createSignal("")
  const [recovery, setRecovery] = createSignal<string[]>([])

  const run = async (f: () => Promise<void>) => {
    setBusy(true)
    setError("")
    try {
      await f()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  const leave = (next: string) => window.location.assign(safeNext(next))

  return (
    <Box class="settings-cards">
      <Show when={!status.loading} fallback={<Text class="muted">{t("common.loading")}</Text>}>
        <Show when={status()?.browserLogin} fallback={<Box tag="section" class="settings-card"><Text class="settings-card-sub">{tset("security.none")}</Text></Box>}>
          <Box tag="section" class="settings-card" aria-labelledby="settings-sessions-title">
            <Text tag="h2" id="settings-sessions-title" class="settings-card-title">{tset("security.sessions")}</Text>
            <Text class="settings-card-sub">{tset("security.sessionsLead", { n: status()?.sessions ?? 0 })}</Text>
            <Box class="settings-actions">
              <Button class="btn ghost" type="button" data-auth="logout" disabled={busy()} onClick={() => void run(async () => leave((await logout()).next))}>
                {tset("security.logout")}
              </Button>
              <Button
                class="btn danger"
                type="button"
                data-auth="revoke-all"
                disabled={busy()}
                onClick={() => {
                  if (window.confirm(tset("security.revokeAllConfirm"))) void run(async () => leave((await revokeAllSessions()).next))
                }}
              >
                {tset("security.revokeAll")}
              </Button>
            </Box>
          </Box>
          <Show when={status()?.totp.available}>
            <Box tag="section" class="settings-card" aria-labelledby="settings-totp-title">
              <Text tag="h2" id="settings-totp-title" class="settings-card-title">{tset("security.totp")}</Text>
              <Show when={recovery().length > 0}>
                <Text class="settings-card-sub">{tset("security.recoveryOnce")}</Text>
                <Box tag="ul" class="settings-recovery" data-auth="recovery-codes">
                  <For each={recovery()}>{(c) => <Box tag="li"><Text tag="code">{c}</Text></Box>}</For>
                </Box>
                <Button class="btn ghost" type="button" onClick={() => setRecovery([])}>{tset("security.recoveryDone")}</Button>
              </Show>
              <Show when={recovery().length === 0}>
                <Show
                  when={status()?.totp.enabled}
                  fallback={
                    <Show
                      when={setup()}
                      fallback={
                        <>
                          <Text class="settings-card-sub">{tset("security.totpOff")}</Text>
                          <Button class="btn primary" type="button" data-auth="totp-setup" disabled={busy()} onClick={() => void run(async () => { setSetup(await totpSetup()) })}>
                            {tset("security.totpStart")}
                          </Button>
                        </>
                      }
                    >
                      {(s) => (
                        <>
                          <Text class="settings-card-sub">{tset("security.totpScan")}</Text>
                          <Image class="settings-qr" src={qrDataUrl(s().qrSvg)} alt={tset("security.totpQr")} width="200" height="200" />
                          <Text class="settings-card-sub">{tset("security.totpSecret")}</Text>
                          <Text tag="code" data-auth="totp-secret">{s().secret}</Text>
                          <Input type="text" inputmode="numeric" autocomplete="one-time-code" placeholder={tset("security.codePlaceholder")} value={code()} onInput={(e) => setCode(e.currentTarget.value)} />
                          <Button
                            class="btn primary"
                            type="button"
                            data-auth="totp-enable"
                            disabled={busy() || code().trim().length < 6}
                            onClick={() =>
                              void run(async () => {
                                setRecovery((await totpEnable(code().trim())).recoveryCodes)
                                setSetup(null)
                                setCode("")
                                await refetch()
                              })
                            }
                          >
                            {tset("security.totpEnable")}
                          </Button>
                        </>
                      )}
                    </Show>
                  }
                >
                  <Text class="settings-card-sub">{tset("security.totpOn", { n: status()?.totp.recoveryLeft ?? 0 })}</Text>
                  <Input type="text" autocomplete="one-time-code" placeholder={tset("security.codeOrRecovery")} value={code()} onInput={(e) => setCode(e.currentTarget.value)} />
                  <Button
                    class="btn danger"
                    type="button"
                    data-auth="totp-disable"
                    disabled={busy() || !code().trim()}
                    onClick={() =>
                      void run(async () => {
                        await totpDisable(code().trim())
                        setCode("")
                        await refetch()
                      })
                    }
                  >
                    {tset("security.totpDisable")}
                  </Button>
                </Show>
              </Show>
            </Box>
          </Show>
          <Show when={error()}>
            <Text class="settings-card-sub" role="alert">{error()}</Text>
          </Show>
        </Show>
      </Show>
    </Box>
  )
}
