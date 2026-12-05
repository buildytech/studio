/**
 * Follow-up queue of a chat (vibechat-desktop ADR 0010): the pure part. A message written while the agent works waits on
 * the host and becomes the next turn when the run ends cleanly; the host reports the queue with `queue.changed`.
 */
import { FOLLOW_UPS_MAX, type AgentEvent, type QueuedFollowUp } from "@buildy/agent-contract"
import type { CachedChatMessage } from "../chat-store"

export type QueueState = {
  items: QueuedFollowUp[]
  /** Nothing runs and the messages were not sent by themselves (the run was stopped or failed): "Send now" starts them. */
  held: boolean
}

export const EMPTY_QUEUE: QueueState = { items: [], held: false }

type QueueEvent = Extract<AgentEvent, { type: "queue.changed" }>

export function queueFromEvent(event: QueueEvent): QueueState {
  return { items: event.items, held: event.held }
}

/** The answer of POST .../queue: the host's own `queue.changed` may have arrived first. */
export function withItem(state: QueueState, item: QueuedFollowUp): QueueState {
  if (state.items.some((i) => i.id === item.id)) return state
  return { ...state, items: [...state.items, item] }
}

export function replaceItem(state: QueueState, item: QueuedFollowUp): QueueState {
  return { ...state, items: state.items.map((i) => (i.id === item.id ? item : i)) }
}

export function withoutItem(state: QueueState, id: string): QueueState {
  const items = state.items.filter((i) => i.id !== id)
  return { items, held: items.length > 0 && state.held }
}

/** The user message a delivered follow-up becomes in the chat (marked, so the bubble says where it came from). */
export function deliveredMessage(event: QueueEvent): CachedChatMessage | null {
  const d = event.delivered
  if (!d) return null
  return { id: `fu-${d.id}`, role: "user", text: d.text, followUp: true, ...(event.runId ? { runId: event.runId } : {}) }
}

export type ComposerMode = "send" | "queue" | "blocked"

/**
 * What Enter / the send button does: send while idle; queue while the agent works and the host can queue; otherwise
 * nothing (an older host: the composer waits for the run, as before). A screenshot cannot be queued (text only).
 */
export function composerMode(input: {
  running: boolean
  followUps: boolean
  hasAttachment: boolean
  queued: number
}): ComposerMode {
  if (!input.running) return "send"
  if (!input.followUps || input.hasAttachment || input.queued >= FOLLOW_UPS_MAX) return "blocked"
  return "queue"
}
