import { describe, expect, test } from "bun:test"
import { AgentEventSchema, FOLLOW_UPS_MAX } from "@buildy/agent-contract"
import {
  EMPTY_QUEUE,
  composerMode,
  deliveredMessage,
  queueFromEvent,
  replaceItem,
  withItem,
  withoutItem,
} from "./follow-ups"

const parse = (raw: unknown) => {
  const e = AgentEventSchema.parse(raw)
  if (e.type !== "queue.changed") throw new Error("not a queue event")
  return e
}

describe("follow-up queue events", () => {
  test("queue.changed parses; held defaults to false; the delivered message becomes a marked user row", () => {
    const e = parse({
      type: "queue.changed",
      sessionId: "s1",
      runId: "r2",
      items: [{ id: "b", text: "second", createdAt: "2026-12-06T00:00:00Z" }],
      delivered: { id: "a", text: "first", createdAt: "2026-12-06T00:00:00Z" },
    })
    expect(e.held).toBe(false)
    expect(queueFromEvent(e)).toEqual({ items: [{ id: "b", text: "second", createdAt: "2026-12-06T00:00:00Z" }], held: false })
    expect(deliveredMessage(e)).toEqual({ id: "fu-a", role: "user", text: "first", followUp: true, runId: "r2" })
  })

  test("a snapshot without a delivered message adds no row", () => {
    const e = parse({ type: "queue.changed", sessionId: "s1", items: [], held: true })
    expect(deliveredMessage(e)).toBeNull()
    expect(queueFromEvent(e).held).toBe(true)
  })

  test("run.outcome carries the PromptOutcome of a delivered turn", () => {
    const e = AgentEventSchema.parse({
      type: "run.outcome",
      sessionId: "s1",
      runId: "r2",
      status: "idle",
      text: "done",
      toolCalls: 2,
      filesChanged: 1,
      continues: true,
      usage: { tokensIn: 1, tokensOut: 2 },
    })
    expect(e.type === "run.outcome" && e.continues).toBe(true)
    expect(AgentEventSchema.safeParse({ type: "run.outcome", sessionId: "s1", status: "running" }).success).toBe(false)
  })
})

describe("queue state", () => {
  const a = { id: "a", text: "one" }
  const b = { id: "b", text: "two" }

  test("an answer that arrives after the stream's snapshot does not list a message twice", () => {
    const s = withItem(withItem(EMPTY_QUEUE, a), a)
    expect(s.items).toEqual([a])
  })

  test("edit replaces, remove drops, and an empty queue is not held", () => {
    const s = { items: [a, b], held: true }
    expect(replaceItem(s, { id: "b", text: "two!" }).items[1]!.text).toBe("two!")
    expect(withoutItem(s, "a")).toEqual({ items: [b], held: true })
    expect(withoutItem({ items: [a], held: true }, "a")).toEqual({ items: [], held: false })
  })
})

describe("composer mode", () => {
  const base = { running: true, followUps: true, hasAttachment: false, queued: 0 }
  test("idle sends, a working agent queues", () => {
    expect(composerMode({ ...base, running: false })).toBe("send")
    expect(composerMode(base)).toBe("queue")
  })
  test("an older host keeps the composer waiting for the run", () => {
    expect(composerMode({ ...base, followUps: false })).toBe("blocked")
  })
  test("a screenshot or a full queue cannot be queued", () => {
    expect(composerMode({ ...base, hasAttachment: true })).toBe("blocked")
    expect(composerMode({ ...base, queued: FOLLOW_UPS_MAX })).toBe("blocked")
  })
})
