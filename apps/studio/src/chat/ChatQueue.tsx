import { For, Show, createSignal, type JSX } from "solid-js"
import type { QueuedFollowUp } from "@buildy/agent-contract"
import { Button, Text, Textarea } from "../compose"
import { Box } from "../primitives"
import { t } from "../i18n"

export type ChatQueueProps = {
  items: QueuedFollowUp[]
  /** Nothing runs and the messages were not sent by themselves (the run was stopped or failed). */
  held: boolean
  onEdit: (id: string, text: string) => void | Promise<void>
  onRemove: (id: string) => void | Promise<void>
  onSendNow: (id: string) => void | Promise<void>
}

/** The follow-ups that wait for the agent: queued, editable and removable until the host delivers them. */
export function ChatQueue(props: ChatQueueProps): JSX.Element {
  const [editing, setEditing] = createSignal<string | null>(null)
  const [draft, setDraft] = createSignal("")

  const startEdit = (item: QueuedFollowUp) => {
    setDraft(item.text)
    setEditing(item.id)
  }
  const saveEdit = async (id: string) => {
    const text = draft().trim()
    if (!text) return
    setEditing(null)
    await props.onEdit(id, text)
  }

  return (
    <Box class="chat-queue" role="region" aria-label={t("chat.queueTitle")} aria-live="polite">
      <Show when={props.held}>
        <Text class="chat-queue-held">{t("chat.queueHeld")}</Text>
      </Show>
      <For each={props.items}>
        {(item) => (
          <Box class="chat-queue-item">
            <Show
              when={editing() === item.id}
              fallback={
                <>
                  <Box class="chat-queue-body">
                    <Text tag="span" class="chat-queue-badge">
                      {props.held ? t("chat.queueHeldBadge") : t("chat.queueQueued")}
                    </Text>
                    <Text class="chat-queue-text">{item.text}</Text>
                  </Box>
                  <Box class="chat-queue-actions">
                    <Button type="button" variant="outline" size="sm" onClick={() => void props.onSendNow(item.id)}>
                      {t("chat.queueSendNow")}
                    </Button>
                    <Button type="button" variant="outline" size="sm" onClick={() => startEdit(item)}>
                      {t("common.edit")}
                    </Button>
                    <Button type="button" variant="outline" size="sm" onClick={() => void props.onRemove(item.id)}>
                      {t("common.remove")}
                    </Button>
                  </Box>
                </>
              }
            >
              <Textarea
                class="chat-queue-edit"
                rows={2}
                value={draft()}
                aria-label={t("chat.queueEditLabel")}
                onInput={(e: InputEvent & { currentTarget: HTMLTextAreaElement }) => setDraft(e.currentTarget.value)}
                onKeyDown={(e: KeyboardEvent) => {
                  if (e.key === "Escape") {
                    e.preventDefault()
                    e.stopPropagation()
                    setEditing(null)
                  }
                }}
              />
              <Box class="chat-queue-actions">
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  disabled={!draft().trim()}
                  onClick={() => void saveEdit(item.id)}
                >
                  {t("common.save")}
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={() => setEditing(null)}>
                  {t("common.cancel")}
                </Button>
              </Box>
            </Show>
          </Box>
        )}
      </For>
    </Box>
  )
}
