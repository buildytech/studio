import { For, Show, Suspense, createEffect, createResource, lazy, type Component, type JSX } from "solid-js"
import { A, useNavigate, useParams } from "@solidjs/router"
import { api } from "../api"
import { SettingsIcon, type SettingsIconName } from "../app-icons/settings-icons"
import { t } from "../i18n"
import { tset, type SettingsKey } from "../i18n/settings"
import { ProjectMenu } from "../project-menu/ProjectMenu"
import { Box, Text } from "../primitives"
import "./settings.css"

/**
 * Project settings (/p/:id/settings/<section>): what the host keeps per project, next to the server-wide Settings
 * (ADR 0007) and in the same chunk, look and dictionary. A section is one entry here and a component under project/.
 */
export type ProjectSettingsSection = {
  id: string
  icon: SettingsIconName
  /** Menu label and panel title; `${label}.lead` must exist. */
  label: Extract<SettingsKey, `project.section.${string}`>
  load: () => Promise<{ default: Component<{ projectId: string }> }>
  /**
   * Shown only when the host offers it for this project (`managed`: a server with a PostgreSQL cluster; `domains`: a
   * server that serves custom domains, ADR 0020; `git`: a server with git accounts, ADR 0021).
   */
  requires?: "managed" | "domains" | "git"
}

export const PROJECT_SETTINGS_SECTIONS: readonly ProjectSettingsSection[] = [
  { id: "network", icon: "globe", label: "project.section.network", load: () => import("./project/Network") },
  { id: "managed", icon: "database", label: "project.section.managed", load: () => import("./project/Managed"), requires: "managed" },
  { id: "domain", icon: "link", label: "project.section.domain", load: () => import("./project/Domain"), requires: "domains" },
  { id: "git", icon: "git-branch", label: "project.section.git", load: () => import("./project/Git"), requires: "git" },
  { id: "variables", icon: "file-text", label: "project.section.variables", load: () => import("./project/SiteVariables") },
]

/** The sections this host offers for the project. */
export function visibleSections(managedAvailable: boolean, domainsAvailable = false, gitAvailable = false): ProjectSettingsSection[] {
  return PROJECT_SETTINGS_SECTIONS.filter(
    (s) =>
      !s.requires ||
      (s.requires === "managed" && managedAvailable) ||
      (s.requires === "domains" && domainsAvailable) ||
      (s.requires === "git" && gitAvailable),
  )
}

const components = new Map<string, Component<{ projectId: string }>>()
function sectionComponent(s: ProjectSettingsSection): Component<{ projectId: string }> {
  let c = components.get(s.id)
  if (!c) {
    c = lazy(s.load)
    components.set(s.id, c)
  }
  return c
}

export default function ProjectSettingsPage(): JSX.Element {
  const params = useParams<{ id: string; section?: string }>()
  const navigate = useNavigate()
  const [projects] = createResource(() => api.listProjects().catch(() => ({ projects: [] })))
  const project = () => projects()?.projects.find((p) => p.id === params.id)
  const [managed] = createResource(
    () => params.id,
    (id) => api.managed(id).then((m) => m.available).catch(() => false),
  )
  const [domains] = createResource(
    () => params.id,
    (id) => api.domains(id).then((d) => d.available).catch(() => false),
  )
  const [git] = createResource(
    () => params.id,
    () => api.gitAccounts().then((g) => g.available).catch(() => false),
  )
  const sections = () => visibleSections(managed() === true, domains() === true, git() === true)
  const active = () => {
    const all = sections()
    const want = all.find((s) => s.id === params.section)
    // A hidden section asked by URL waits for the host's answer before falling back.
    if (!want && params.section === "managed" && managed.loading) return undefined
    if (!want && params.section === "domain" && domains.loading) return undefined
    if (!want && params.section === "git" && git.loading) return undefined
    return want ?? all[0]
  }
  const base = () => `/p/${encodeURIComponent(params.id)}`

  createEffect(() => {
    const s = active()
    if (s && params.section !== s.id) navigate(`${base()}/settings/${s.id}`, { replace: true })
  })

  return (
    <Box class="settings-screen">
      <Box tag="header" class="settings-top">
        <Box class="brand-lockup">
          <A href="/" class="brand">{t("brand.name")}</A>
          <Text tag="span" class="brand-tag">{tset("project.title", { name: project()?.name ?? "" })}</Text>
        </Box>
        <Box class="settings-top-right">
          <ProjectMenu project={project() ? { id: project()!.id, name: project()!.name } : undefined} />
          <A class="btn ghost settings-back" href={base()}>
            <SettingsIcon name="arrow-left" size={14} />
            <Text tag="span">{tset("project.back")}</Text>
          </A>
        </Box>
      </Box>
      <Box class="settings-layout">
        <Box tag="aside" class="settings-aside">
          <Box tag="nav" class="settings-nav" aria-label={tset("project.navLabel")}>
            <Box tag="ul" class="settings-nav-list">
              <For each={sections()}>
                {(s) => (
                  <Box tag="li">
                    <A class="settings-nav-link" href={`${base()}/settings/${s.id}`} activeClass="is-active" inactiveClass="">
                      <SettingsIcon name={s.icon} size={15} />
                      <Text tag="span">{tset(s.label)}</Text>
                    </A>
                  </Box>
                )}
              </For>
            </Box>
          </Box>
        </Box>
        <Box tag="main" class="settings-panel" aria-labelledby="project-settings-title">
          <Show when={projects.state === "ready" && !project()}>
            <Text class="form-error settings-banner" role="alert">{tset("project.notFound")}</Text>
          </Show>
          <Show when={project() && active()} keyed>
            {(s) => {
              const Section = sectionComponent(s)
              return (
                <>
                  <Box class="settings-panel-head">
                    <Text tag="h1" id="project-settings-title" class="settings-panel-title">{tset(s.label)}</Text>
                    <Text class="settings-card-sub">{tset(`${s.label}.lead` as SettingsKey)}</Text>
                  </Box>
                  <Suspense fallback={<Text class="muted">{t("common.loading")}</Text>}>
                    <Section projectId={params.id} />
                  </Suspense>
                </>
              )
            }}
          </Show>
        </Box>
      </Box>
    </Box>
  )
}
