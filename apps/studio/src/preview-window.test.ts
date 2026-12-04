import { describe, expect, test } from "bun:test"
import { createPreviewWindows, previewWindowName, type WindowLike } from "./preview-window"

function fakeWindow(): WindowLike & { focused: number; closedByUs: boolean } {
  const w = {
    closed: false,
    focused: 0,
    closedByUs: false,
    opener: { the: "studio" } as unknown,
    location: { href: "about:blank" },
    focus() {
      w.focused += 1
    },
    close() {
      w.closed = true
      w.closedByUs = true
    },
  }
  return w
}

describe("createPreviewWindows", () => {
  test("opens a named window, cuts the opener, then sends it to the grant", async () => {
    const win = fakeWindow()
    const calls: Array<[string, string]> = []
    const pw = createPreviewWindows((url, name) => {
      calls.push([url, name])
      return win
    })
    const grants: string[] = []
    const r = await pw.show("p1", "/", async () => {
      expect(win.opener).toBeNull() // already cut when the grant is asked for
      expect(win.location.href).toBe("about:blank")
      grants.push("g")
      return "http://p1.preview.localhost:8091/?__buildy_grant=abc"
    })
    expect(r).toBe("opened")
    expect(calls).toEqual([["", previewWindowName("p1")]]) // a blank window first: the click is the only gesture
    expect(win.location.href).toContain("__buildy_grant=abc")
    expect(pw.isOpen("p1")).toBe(true)
  })

  test("a later click focuses the same window and asks for no new grant", async () => {
    const win = fakeWindow()
    let opens = 0
    const pw = createPreviewWindows(() => {
      opens += 1
      return win
    })
    await pw.show("p1", "/", async () => "http://x/?g=1")
    const before = win.location.href
    const r = await pw.show("p1", "/", async () => {
      throw new Error("no grant for a plain focus")
    })
    expect(r).toBe("focused")
    expect(opens).toBe(1)
    expect(win.location.href).toBe(before)
    expect(win.focused).toBeGreaterThanOrEqual(2)
  })

  test("another route reuses the window and navigates it", async () => {
    const win = fakeWindow()
    let opens = 0
    const pw = createPreviewWindows(() => {
      opens += 1
      return win
    })
    await pw.show("p1", "/", async () => "http://x/?g=1")
    expect(await pw.show("p1", "/admin", async () => "http://x/admin?g=2")).toBe("focused")
    expect(opens).toBe(1)
    expect(win.location.href).toBe("http://x/admin?g=2")
  })

  test("a closed window is opened again", async () => {
    const wins = [fakeWindow(), fakeWindow()]
    let n = 0
    const pw = createPreviewWindows(() => wins[n++]!)
    await pw.show("p1", "/", async () => "http://x/?g=1")
    wins[0]!.closed = true
    expect(pw.isOpen("p1")).toBe(false)
    expect(await pw.show("p1", "/", async () => "http://x/?g=2")).toBe("opened")
    expect(n).toBe(2)
  })

  test("a blocked popup and a failed grant report it and leave nothing behind", async () => {
    const blocked = createPreviewWindows(() => null)
    expect(await blocked.show("p1", "/", async () => "x")).toBe("blocked")
    const win = fakeWindow()
    const pw = createPreviewWindows(() => win)
    expect(
      await pw.show("p1", "/", async () => {
        throw new Error("409")
      }),
    ).toBe("failed")
    expect(win.closedByUs).toBe(true)
    expect(pw.isOpen("p1")).toBe(false)
  })

  test("each project has its own window", async () => {
    const a = fakeWindow()
    const b = fakeWindow()
    const names: string[] = []
    const pw = createPreviewWindows((_u, name) => {
      names.push(name)
      return names.length === 1 ? a : b
    })
    await pw.show("p1", "/", async () => "http://a/")
    await pw.show("p2", "/", async () => "http://b/")
    expect(names).toEqual(["buildy-preview-p1", "buildy-preview-p2"])
  })
})
