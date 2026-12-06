import { For, Show, createEffect, createResource, createSignal, onCleanup, type JSX } from "solid-js"
import { A } from "@solidjs/router"
import { AppIcon } from "../app-icons"
import { t } from "../i18n"
import { Box, Button, Text } from "../primitives"
import {
  buildProjectMenuContext,
  projectMenuLabel,
  projectMenuVersion,
  visibleProjectMenuItems,
  type ProjectMenuContext,
  type ProjectMenuItem,
  type ProjectRef,
} from "./registry"

/**
 * Generic project menu (ADR 0010). Renders registered contributions only; the shell must not
 * import features here. Hidden when `project` is missing (projects list, global Settings).
 */
export function ProjectMenu(props: { project: ProjectRef | null | undefined }): JSX.Element {
  return (
    <Show when={props.project}>
      {(project) => <ProjectMenuButton project={project()} />}
    </Show>
  )
}

function ProjectMenuButton(props: { project: ProjectRef }): JSX.Element {
  const [open, setOpen] = createSignal(false)
  const [focusAt, setFocusAt] = createSignal<"first" | "last">("first")
  let root: HTMLElement | undefined
  let menuEl: HTMLElement | undefined

  const [ctx] = createResource(
    () => {
      projectMenuVersion()
      return props.project
    },
    (project) => buildProjectMenuContext(project),
  )

  const menuCtx = (): ProjectMenuContext => ctx() ?? { project: props.project }

  const items = (): ProjectMenuItem[] => {
    projectMenuVersion()
    return visibleProjectMenuItems(menuCtx())
  }

  const close = () => setOpen(false)

  const openMenu = (at: "first" | "last" = "first") => {
    setFocusAt(at)
    setOpen(true)
  }

  const toggle = () => {
    if (open()) close()
    else openMenu("first")
  }

  const itemEls = () =>
    menuEl ? [...menuEl.querySelectorAll<HTMLElement>("[role='menuitem']")] : []

  const focusItem = (index: number) => {
    const els = itemEls()
    if (!els.length) return
    const i = ((index % els.length) + els.length) % els.length
    els[i]?.focus()
  }

  createEffect(() => {
    if (!open()) return
    const onDoc = (e: MouseEvent) => {
      const target = e.target as Node | null
      if (target && root?.contains(target)) return
      close()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation()
        close()
        root?.querySelector<HTMLElement>("[data-project-menu-trigger]")?.focus()
      }
    }
    document.addEventListener("mousedown", onDoc)
    document.addEventListener("keydown", onKey)
    onCleanup(() => {
      document.removeEventListener("mousedown", onDoc)
      document.removeEventListener("keydown", onKey)
    })
  })

  createEffect(() => {
    if (!open()) return
    const els = itemEls()
    if (!els.length) return
    els[focusAt() === "last" ? els.length - 1 : 0]?.focus()
  })

  const onTriggerKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault()
      openMenu("first")
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      openMenu("last")
    }
  }

  const onMenuKey = (e: KeyboardEvent) => {
    const els = itemEls()
    if (!els.length) return
    const i = els.indexOf(document.activeElement as HTMLElement)
    if (e.key === "ArrowDown") {
      e.preventDefault()
      focusItem(i + 1)
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      focusItem(i - 1)
    } else if (e.key === "Home") {
      e.preventDefault()
      focusItem(0)
    } else if (e.key === "End") {
      e.preventDefault()
      focusItem(els.length - 1)
    } else if (e.key === "Tab") {
      close()
    }
  }

  return (
    <Box
      class="studio-account"
      data-project-menu
      ref={(el) => {
        root = el
      }}
    >
      <Button
        type="button"
        class="studio-account-trigger"
        data-project-menu-trigger
        aria-haspopup="menu"
        aria-controls="studio-project-menu"
        expanded={open()}
        aria-label={t("studio.projectMenuLabel")}
        onClick={toggle}
        onKeyDown={onTriggerKey}
      >
        <Text tag="span" class="studio-cursor-user">{t("studio.projectMenu")}</Text>
        <AppIcon name="chevron-down" size={12} class="studio-account-caret" />
      </Button>
      <Show when={open()}>
        <Box
          id="studio-project-menu"
          class="studio-account-menu"
          role="menu"
          aria-label={t("studio.projectMenuLabel")}
          onKeyDown={onMenuKey}
          ref={(el) => {
            menuEl = el
          }}
        >
          <For each={items()}>
            {(item) => (
              <A
                class="studio-account-item studio-account-radio"
                role="menuitem"
                tabIndex={-1}
                href={item.href(menuCtx())}
                data-project-menu-item={item.id}
                onClick={close}
              >
                {item.icon ? <AppIcon name={item.icon} size={14} /> : null}
                <Text tag="span">{projectMenuLabel(item, menuCtx())}</Text>
              </A>
            )}
          </For>
        </Box>
      </Show>
    </Box>
  )
}
