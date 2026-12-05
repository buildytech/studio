import { For, Show, onCleanup, onMount, type JSX } from "solid-js"
import { Box, Button, Text } from "../primitives"
import { AppIcon, type IconName } from "../app-icons"
import { cssVars } from "../lib/css-vars"
import { t } from "../i18n"
import type { TreeAction } from "./file-ops"

export type TreeMenuItem = { action: TreeAction; label: string; icon: IconName; danger?: boolean; disabled?: boolean }

/** Where a menu opens inside a viewport: the pointer's corner, pulled back in when it would run past the edge. */
export function menuPosition(
  x: number,
  y: number,
  viewport: { width: number; height: number },
  size = { width: 200, height: 190 },
): { x: number; y: number } {
  return {
    x: Math.max(4, Math.min(x, viewport.width - size.width - 4)),
    y: Math.max(4, Math.min(y, viewport.height - size.height - 4)),
  }
}

/** The context menu of a tree row: arrow keys move, Enter picks, Escape or a click outside closes. */
export function TreeMenu(props: {
  x: number
  y: number
  items: TreeMenuItem[]
  /** Why the items are disabled (a protected path), shown under them. */
  note?: string
  onPick: (action: TreeAction) => void
  onClose: () => void
}): JSX.Element {
  let root: HTMLElement | undefined
  const pos = () =>
    menuPosition(props.x, props.y, { width: window.innerWidth, height: window.innerHeight })

  const buttons = () => Array.from(root?.querySelectorAll<HTMLElement>("[role=menuitem]:not(:disabled)") ?? [])

  onMount(() => {
    buttons()[0]?.focus()
    const away = (e: Event) => {
      if (root && !root.contains(e.target as Node)) props.onClose()
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault()
        props.onClose()
        return
      }
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return
      e.preventDefault()
      const list = buttons()
      if (list.length === 0) return
      const at = list.indexOf(document.activeElement as HTMLElement)
      const next = e.key === "ArrowDown" ? (at + 1) % list.length : (at - 1 + list.length) % list.length
      list[next]?.focus()
    }
    document.addEventListener("pointerdown", away, true)
    document.addEventListener("keydown", key, true)
    window.addEventListener("resize", props.onClose)
    window.addEventListener("blur", props.onClose)
    onCleanup(() => {
      document.removeEventListener("pointerdown", away, true)
      document.removeEventListener("keydown", key, true)
      window.removeEventListener("resize", props.onClose)
      window.removeEventListener("blur", props.onClose)
    })
  })

  return (
    <Box
      class="ws-menu"
      role="menu"
      aria-label={t("editor.fileActions")}
      ref={(el) => {
        root = el
        cssVars(el, () => ({ "--menu-x": `${pos().x}px`, "--menu-y": `${pos().y}px` }))
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <For each={props.items}>
        {(item) => (
          <Button
            type="button"
            role="menuitem"
            class="ws-menu-item"
            classList={{ danger: item.danger }}
            disabled={item.disabled}
            onClick={() => props.onPick(item.action)}
          >
            <AppIcon name={item.icon} size={14} />
            <Text tag="span">{item.label}</Text>
          </Button>
        )}
      </For>
      <Show when={props.note}>
        <Text class="ws-menu-empty" role="note">{props.note}</Text>
      </Show>
      <Show when={props.items.length === 0}>
        <Text class="ws-menu-empty">{t("editor.noFilesYet")}</Text>
      </Show>
    </Box>
  )
}
