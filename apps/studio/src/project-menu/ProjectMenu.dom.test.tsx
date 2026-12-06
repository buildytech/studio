import { afterEach, describe, expect, test } from "bun:test"
import { MemoryRouter, Route } from "@solidjs/router"
import { render } from "solid-js/web"

import { ProjectMenu } from "./ProjectMenu"
import {
  registerProjectMenuContext,
  registerProjectMenuItem,
  resetProjectMenuForTests,
} from "./registry"

const tick = () => new Promise((r) => setTimeout(r, 0))
const settle = async () => {
  for (let i = 0; i < 8; i++) await tick()
}

const project = { id: "p1", name: "Demo" }

function mount(projectProp: { id: string; name: string } | null | undefined = project): HTMLElement {
  const host = document.createElement("div")
  document.body.append(host)
  render(
    () => (
      <MemoryRouter>
        <Route path="/" component={() => <ProjectMenu project={projectProp} />} />
      </MemoryRouter>
    ),
    host,
  )
  return host
}

afterEach(() => {
  resetProjectMenuForTests()
  document.body.replaceChildren()
})

describe("ProjectMenu", () => {
  test("hidden when no project is open", () => {
    const host = mount(null)
    expect(host.querySelector("[data-project-menu]")).toBeNull()
    expect(host.textContent).not.toContain("Project")
    host.remove()
  })

  test("the button says Project, opens a menu, and lists only visible items", async () => {
    registerProjectMenuItem({
      id: "settings",
      order: 10,
      label: "Project settings",
      visible: () => true,
      href: (ctx) => `/p/${ctx.project.id}/settings`,
    })
    registerProjectMenuItem({
      id: "network",
      order: 20,
      label: "Network & tools",
      visible: () => true,
      href: (ctx) => `/p/${ctx.project.id}/settings/network`,
    })
    registerProjectMenuItem({
      id: "managed",
      order: 30,
      label: "Managed mode",
      visible: (ctx) => ctx.managedAvailable === true,
      href: (ctx) => `/p/${ctx.project.id}/settings/managed`,
    })
    registerProjectMenuItem({
      id: "connect-agent",
      order: 40,
      label: "Connect agent",
      visible: () => false,
      href: () => "/broken",
    })
    const host = mount()
    const trigger = host.querySelector<HTMLButtonElement>("[data-project-menu-trigger]")!
    expect(trigger.textContent).toContain("Project")
    expect(trigger.getAttribute("aria-haspopup")).toBe("menu")
    expect(trigger.getAttribute("aria-expanded")).toBe("false")
    expect(host.querySelector("[role=menu]")).toBeNull()

    trigger.click()
    await settle()
    const menu = host.querySelector("[role=menu]")!
    expect(trigger.getAttribute("aria-expanded")).toBe("true")
    expect(menu.getAttribute("aria-label")).toBeTruthy()
    const ids = [...host.querySelectorAll("[data-project-menu-item]")].map((el) => el.getAttribute("data-project-menu-item"))
    expect(ids).toEqual(["settings", "network"])
    expect(host.textContent).not.toContain("Connect agent")
    expect(host.textContent).not.toContain("Managed mode")
    expect(host.querySelector('[data-project-menu-item="settings"]')?.getAttribute("href")).toBe("/p/p1/settings")
    expect(host.querySelector('[data-project-menu-item="network"]')?.getAttribute("href")).toBe("/p/p1/settings/network")
    host.remove()
  })

  test("a context provider can reveal an item without editing the menu", async () => {
    registerProjectMenuContext({
      id: "managed",
      provide: () => ({ managedAvailable: true }),
    })
    registerProjectMenuItem({
      id: "managed",
      order: 10,
      label: "Managed mode",
      visible: (ctx) => ctx.managedAvailable === true,
      href: (ctx) => `/p/${ctx.project.id}/settings/managed`,
    })
    const host = mount()
    await settle()
    host.querySelector<HTMLButtonElement>("[data-project-menu-trigger]")!.click()
    await settle()
    expect(host.querySelector('[data-project-menu-item="managed"]')?.getAttribute("href")).toBe(
      "/p/p1/settings/managed",
    )
    host.remove()
  })

  test("keyboard: ArrowDown opens, arrows move, Escape returns focus to the button", async () => {
    registerProjectMenuItem({
      id: "settings",
      order: 10,
      label: "Project settings",
      visible: () => true,
      href: () => "/settings",
    })
    registerProjectMenuItem({
      id: "network",
      order: 20,
      label: "Network & tools",
      visible: () => true,
      href: () => "/network",
    })
    const host = mount()
    const trigger = host.querySelector<HTMLButtonElement>("[data-project-menu-trigger]")!
    trigger.focus()
    trigger.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }))
    await settle()
    const menu = host.querySelector("[role=menu]")!
    expect(menu).toBeTruthy()
    const items = [...host.querySelectorAll<HTMLElement>("[role=menuitem]")]
    expect(items).toHaveLength(2)
    expect(document.activeElement).toBe(items[0])
    items[0]!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }))
    await settle()
    expect(document.activeElement).toBe(items[1])
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
    await settle()
    expect(host.querySelector("[role=menu]")).toBeNull()
    expect(document.activeElement).toBe(trigger)
    host.remove()
  })
})
