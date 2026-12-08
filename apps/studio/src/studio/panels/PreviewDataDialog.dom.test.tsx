import { describe, expect, test } from "bun:test"
import { render } from "solid-js/web"
import { PreviewDataDialog, type PreviewDataDialogProps } from "./PreviewDataDialog"
import type { PreviewDataInfo, PreviewDataResult } from "../../host/types"

const info = (over: Partial<PreviewDataInfo> = {}): PreviewDataInfo => ({
  supported: true,
  kind: "sqlite",
  hasData: true,
  keep: 5,
  backups: [{ id: "20261206-100000-000", createdAt: "2026-12-06T10:00:00Z", reason: "reset", files: 3, bytes: 10 }],
  ...over,
})
const done = (over: Partial<PreviewDataResult> = {}): PreviewDataResult => ({
  ok: true,
  action: "reset",
  backup: { id: "20261206-110000-000", createdAt: "2026-12-06T11:00:00Z", reason: "reset", files: 3, bytes: 10 },
  removed: 3,
  restarted: true,
  ...over,
})

async function mount(over: Partial<PreviewDataDialogProps> = {}) {
  const host = document.createElement("div")
  document.body.append(host)
  const calls: string[] = []
  const props: PreviewDataDialogProps = {
    load: async () => info(),
    run: async (mode) => {
      calls.push(mode)
      return done({ action: mode })
    },
    onDone: () => calls.push("done"),
    onClose: () => calls.push("close"),
    ...over,
  }
  render(() => <PreviewDataDialog {...props} mount={host} />, host)
  await new Promise((r) => setTimeout(r, 0))
  return { host, calls }
}

const click = (host: HTMLElement, selector: string) => (host.querySelector(selector) as HTMLButtonElement).click()
const tick = () => new Promise((r) => setTimeout(r, 0))

describe("PreviewDataDialog", () => {
  test("confirm: says what is lost and which seeds run, runs only on the destructive button", async () => {
    const { host, calls } = await mount()
    expect(host.querySelector("[role=dialog]")).not.toBeNull()
    expect(host.textContent).toContain("Reset preview data")
    expect(host.querySelector("[data-destructive]")?.textContent).toContain("removed from the preview")
    expect(host.textContent).toContain("database/seeders")
    expect(host.textContent).toContain("Latest backup:")
    expect(calls).toEqual([])
    click(host, '[data-preview-data-run="reset"]')
    await tick()
    expect(calls).toEqual(["reset", "done"])
    expect(host.querySelector("[data-preview-data-done]")?.textContent).toContain("The data was reset")
    expect(host.textContent).toContain("Backup: 20261206-110000-000")
    expect(host.querySelector("[style]")).toBeNull()
  })

  test("restore: a switch to the latest backup, with its own confirm text", async () => {
    const { host, calls } = await mount()
    const switcher = [...host.querySelectorAll("button")].find((b) => b.textContent === "Restore latest backup") as HTMLButtonElement
    switcher.click()
    await tick()
    expect(host.textContent).toContain("Restore preview data")
    expect(host.textContent).toContain("undo it")
    click(host, '[data-preview-data-run="restore"]')
    await tick()
    expect(calls).toEqual(["restore", "done"])
    expect(host.querySelector("[data-preview-data-done]")?.textContent).toContain("The backup was restored")
  })

  test("without backups there is nothing to restore, and a data folder too large cannot be reset", async () => {
    const none = await mount({ load: async () => info({ backups: [] }) })
    expect(none.host.textContent).toContain("No backups yet.")
    expect([...none.host.querySelectorAll("button")].some((b) => b.textContent === "Restore latest backup")).toBe(false)
    const big = await mount({ load: async () => info({ tooLarge: true }) })
    expect((big.host.querySelector('[data-preview-data-run="reset"]') as HTMLButtonElement).disabled).toBe(true)
    expect(big.host.querySelector("[role=alert]")?.textContent).toContain("too large")
  })

  test("a refused action stays open with the host's reason; a failed restart says so", async () => {
    const refused = await mount({
      run: async () => {
        throw new Error("The agent is working in this project.")
      },
    })
    click(refused.host, '[data-preview-data-run="reset"]')
    await tick()
    expect(refused.host.querySelector("[role=alert]")?.textContent).toContain("The agent is working")
    expect(refused.host.querySelector("[data-preview-data-done]")).toBeNull()
    const failed = await mount({ run: async () => done({ restarted: false, restartError: "no port" }) })
    click(failed.host, '[data-preview-data-run="reset"]')
    await tick()
    expect(failed.host.querySelector("[data-preview-data-done]")?.textContent).toContain("no port")
  })

  test("the Close button closes it", async () => {
    const { host, calls } = await mount()
    const close = [...host.querySelectorAll("button")].find((b) => b.textContent === "Close") as HTMLButtonElement
    close.click()
    expect(calls).toEqual(["close"])
  })
})
