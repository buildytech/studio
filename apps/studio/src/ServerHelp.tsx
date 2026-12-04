import type { JSX } from "solid-js"
import type { DesktopConnection } from "@buildy/agent-contract"
import { th, type HelpKey } from "./i18n/help"
import { Box, Disclosure, Summary, Text } from "./primitives"
import { ADMIN_KEY_PLACEHOLDER, BACKUP_SETUP, CONSOLE_ADD_KEY, SERVER_DATA_DIR, SSH_KEY_PATHS, sshAddOwnKeyCommands, sshLoginCommand } from "./server-help"

function Step(props: { text: HelpKey; params?: Record<string, string>; code?: string }): JSX.Element {
  return (
    <>
      <Text class="settings-card-sub">{th(props.text, props.params)}</Text>
      {props.code ? <Text tag="pre" class="settings-code">{props.code}</Text> : null}
    </>
  )
}

/**
 * Settings help of the desktop app's server mode: signing in to the server as root once password login is off (the
 * exported admin key, one's own key, the provider's web console as the way back), and backups of the server's data
 * folder to an S3 bucket with restic. Prose from the help dictionary (i18n/help.en.json or help.ru.json), command lines from server-help.ts.
 */
export default function ServerHelp(props: { conn: DesktopConnection }): JSX.Element {
  const address = () => props.conn.target?.address
  const own = () => sshAddOwnKeyCommands(address())
  return (
    <Box tag="section" class="settings-card">
      <Text tag="h2" class="settings-card-title">{th("title")}</Text>
      <Text class="settings-card-sub">{th("lead")}</Text>

      <Disclosure class="settings-help">
        <Summary class="settings-help-summary">{th("ssh.title")}</Summary>
        <Step text="ssh.why" />
        <Step text="ssh.admin" code={sshLoginCommand(address(), ADMIN_KEY_PLACEHOLDER)} />
        <Step text="ssh.old" />
        <Step text="ssh.own" params={{ windows: SSH_KEY_PATHS.windows, unix: SSH_KEY_PATHS.unix }} code={sshLoginCommand(address())} />
        <Step text="ssh.addOwnUnix" code={own().unix} />
        <Step text="ssh.addOwnWindows" code={own().windows} />
        <Step text="ssh.appKey" />
        <Step text="ssh.console" code={CONSOLE_ADD_KEY} />
      </Disclosure>

      <Disclosure class="settings-help">
        <Summary class="settings-help-summary">{th("backup.title")}</Summary>
        <Step text="backup.what" params={{ dir: SERVER_DATA_DIR }} />
        <Step text="backup.where" />
        <Step text="backup.bucket" />
        <Step text="backup.install" code={BACKUP_SETUP.install} />
        <Step text="backup.env" code={BACKUP_SETUP.env} />
        <Step text="backup.password" />
        <Step text="backup.init" code={BACKUP_SETUP.init} />
        <Step text="backup.service" code={BACKUP_SETUP.service} />
        <Step text="backup.timer" code={BACKUP_SETUP.timer} />
        <Step text="backup.enable" code={BACKUP_SETUP.enable} />
        <Step text="backup.check" code={BACKUP_SETUP.check} />
        <Step text="backup.restore" code={BACKUP_SETUP.restore} />
      </Disclosure>
    </Box>
  )
}
