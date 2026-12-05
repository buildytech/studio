import { describe, expect, test } from "bun:test"

const tick = async (n = 5) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0))
}

async function mount(props: Record<string, unknown>) {
  const { render } = await import("solid-js/web")
  const { ChatQueue } = await import("./ChatQueue")
  const host = document.createElement("div")
  document.body.append(host)
  render(() => <ChatQueue {...(props as Parameters<typeof ChatQueue>[0])} />, host)
  await tick()
  return host
}

const buttons = (host: HTMLElement) => [...host.querySelectorAll("button")]
const byText = (host: HTMLElement, text: string) => buttons(host).find((b) => b.textContent?.trim() === text)

describe("ChatQueue", () => {
  test("lists queued messages with a Queued badge and can send, edit and remove them", async () => {
    const calls: string[] = []
    const host = await mount({
      items: [{ id: "a", text: "also fix the footer" }],
      held: false,
      onEdit: (id: string, text: string) => void calls.push(`edit ${id} ${text}`),
      onRemove: (id: string) => void calls.push(`remove ${id}`),
      onSendNow: (id: string) => void calls.push(`send ${id}`),
    })
    expect(host.textContent).toContain("Queued")
    expect(host.textContent).toContain("also fix the footer")
    expect(host.textContent).not.toContain("were not sent")
    byText(host, "Send now")!.click()
    byText(host, "Remove")!.click()
    byText(host, "Edit")!.click()
    await tick()
    const area = host.querySelector("textarea")!
    area.value = "also fix the header"
    area.dispatchEvent(new Event("input", { bubbles: true }))
    await tick()
    byText(host, "Save")!.click()
    await tick()
    expect(calls).toEqual(["send a", "remove a", "edit a also fix the header"])
    host.remove()
  })

  test("a held queue says it was not sent; Escape leaves the editor without saving", async () => {
    const calls: string[] = []
    const host = await mount({
      items: [{ id: "a", text: "hold me" }],
      held: true,
      onEdit: () => void calls.push("edit"),
      onRemove: () => undefined,
      onSendNow: () => undefined,
    })
    expect(host.textContent).toContain("not working")
    expect(host.textContent).toContain("Not sent")
    byText(host, "Edit")!.click()
    await tick()
    host.querySelector("textarea")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
    await tick()
    expect(host.querySelector("textarea")).toBeNull()
    expect(calls).toEqual([])
    host.remove()
  })
})
