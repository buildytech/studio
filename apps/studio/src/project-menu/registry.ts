import { createSignal } from "solid-js"
import type { IconName } from "../app-icons"

/**
 * Project menu contributions (ADR 0010).
 *
 * The app shell owns only the toolbar slot and the generic menu; it must not import any feature.
 * Feature modules (project settings, Network & tools, managed mode, later the graph and the editor)
 * call registerProjectMenuItem / registerProjectMenuContext from the composition root
 * (`src/contributions.ts`). Adding an item does not require editing ProjectMenu or Studio.
 *
 * The Project button renders only when a project is open (hidden on the projects list and on
 * global Settings).
 */

export type ProjectRef = {
  id: string
  name: string
}

/**
 * The shell fills `project` only. Features add their own keys through registerProjectMenuContext
 * (for example `managedAvailable`) and read them in visible() / href().
 */
export type ProjectMenuContext = {
  project: ProjectRef
} & Record<string, unknown>

export type ProjectMenuItem = {
  id: string
  order: number
  /** Already-translated label, or a function so the feature can use its own dictionary. */
  label: string | ((ctx: ProjectMenuContext) => string)
  icon?: IconName
  visible: (ctx: ProjectMenuContext) => boolean
  href: (ctx: ProjectMenuContext) => string
}

export type ProjectMenuContextProvider = {
  id: string
  provide: (project: ProjectRef) => Promise<Record<string, unknown>> | Record<string, unknown>
}

const ID = /^[a-z][a-z0-9-]{0,31}$/

const items: ProjectMenuItem[] = []
const providers: ProjectMenuContextProvider[] = []
const [version, setVersion] = createSignal(0)

/** Reactive version; the menu reads it so a late register() re-renders. */
export const projectMenuVersion = version

function bump(): void {
  setVersion((n) => n + 1)
}

function assertId(id: string, kind: string): void {
  if (!ID.test(id)) {
    throw new Error(`${kind} id ${JSON.stringify(id)}: lowercase letters, digits and dashes`)
  }
}

/** Upsert a menu item (last write wins, so hot reload can re-register). */
export function registerProjectMenuItem(item: ProjectMenuItem): void {
  assertId(item.id, "project menu item")
  const i = items.findIndex((x) => x.id === item.id)
  if (i >= 0) items[i] = item
  else items.push(item)
  bump()
}

/** Upsert a context provider the menu runs when a project is open. */
export function registerProjectMenuContext(provider: ProjectMenuContextProvider): void {
  assertId(provider.id, "project menu context")
  const i = providers.findIndex((x) => x.id === provider.id)
  if (i >= 0) providers[i] = provider
  else providers.push(provider)
  bump()
}

export function projectMenuItems(): readonly ProjectMenuItem[] {
  return [...items].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
}

export function visibleProjectMenuItems(ctx: ProjectMenuContext): ProjectMenuItem[] {
  return projectMenuItems().filter((item) => item.visible(ctx))
}

export function projectMenuLabel(item: ProjectMenuItem, ctx: ProjectMenuContext): string {
  return typeof item.label === "function" ? item.label(ctx) : item.label
}

/** Merge feature context onto `{ project }`. Feature keys never overwrite `project`. */
export async function buildProjectMenuContext(project: ProjectRef): Promise<ProjectMenuContext> {
  const extras = await Promise.all(providers.map((p) => Promise.resolve(p.provide(project))))
  const ctx: ProjectMenuContext = { project }
  for (const extra of extras) {
    for (const [key, value] of Object.entries(extra)) {
      if (key !== "project") ctx[key] = value
    }
  }
  return ctx
}

/** Tests only: drop every contribution. */
export function resetProjectMenuForTests(): void {
  items.length = 0
  providers.length = 0
  bump()
}
