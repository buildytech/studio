/**
 * The preview window of an app shown outside the Studio frame. One named window per project: the first click opens
 * it, later clicks bring it to the front instead of opening more. The window is opened in the click itself (a popup
 * blocker lets only that through) and sent to the one-time grant URL once the host has minted it. It is opened blank,
 * its opener is cut, and only then does it leave for the app's origin: the app (code the agent writes) never gets a
 * handle on the Studio. A `noopener` open could not find the window again by name.
 */
export type WindowLike = {
  closed: boolean
  focus(): void
  location: { href: string }
  opener: unknown
  close(): void
}

export type OpenWindow = (url: string, name: string) => WindowLike | null

export type ShowResult = "opened" | "focused" | "blocked" | "failed"

export function previewWindowName(projectId: string): string {
  return `buildy-preview-${projectId}`
}

type Handle = { win: WindowLike; route: string }

export function createPreviewWindows(open: OpenWindow = (url, name) => window.open(url, name)) {
  const handles = new Map<string, Handle>()
  const live = (id: string): Handle | null => {
    const h = handles.get(id)
    if (!h) return null
    if (h.win.closed) {
      handles.delete(id)
      return null
    }
    return h
  }
  return {
    isOpen: (id: string): boolean => live(id) !== null,
    /**
     * Show the project's preview window at `route`. An open window is focused, and sent to the grant URL again only when
     * the route changed. `grant` mints the URL for a window that has to navigate (called after the window exists).
     */
    async show(id: string, route: string, grant: () => Promise<string>): Promise<ShowResult> {
      const have = live(id)
      if (have && have.route === route) {
        have.win.focus()
        return "focused"
      }
      const win = have?.win ?? open("", previewWindowName(id))
      if (!win) return "blocked"
      if (!have) {
        try {
          win.opener = null
        } catch {
          /* a window that refuses is still a separate window */
        }
      }
      win.focus()
      let url: string
      try {
        url = await grant()
      } catch {
        if (!have) win.close()
        return "failed"
      }
      win.location.href = url
      handles.set(id, { win, route })
      return have ? "focused" : "opened"
    },
  }
}
