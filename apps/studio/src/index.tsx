/* @refresh reload */
import { Show, createSignal, lazy } from "solid-js"
import { render } from "solid-js/web"
import { loadUiCatalog } from "./i18n"
import type { DesktopConnection } from "@buildy/agent-contract"
import { loadDesktopConnection, needsUpdate } from "./desktop-connection"
import { UpdateScreen } from "./UpdateScreen"
import { Route, Router } from "@solidjs/router"
import { Projects } from "./Projects"
import { Studio } from "./Studio"
import { LOCAL_USER, api, clearLegacyBrowserToken } from "./api"
import { HostProvider } from "./host/context"
import { initTheme } from "./theme/prefs"
import "./contributions"
import "./styles/app.css"
import "./styles.css"

clearLegacyBrowserToken()
initTheme()

// Settings (ADR 0007): its own chunk with its dictionary, icons and styles; /settings/<section> deep-links a section.
const SettingsPage = lazy(() => import("./settings/SettingsPage"))
// Project settings (/p/:id/settings/<section>): per-project values the host keeps (Network & tools), same chunk family.
const ProjectSettingsPage = lazy(() => import("./settings/ProjectSettingsPage"))
// The content editor of a managed project (/p/:id/content/:entry?, ADR 0011): EditorY and its agent panel, own chunk.
const ContentPage = lazy(() => import("./content/ContentPage"))
// The site graph of a managed project (/p/:id/graph, ADR 0012): graphology and ForceAtlas2 in a worker, own chunk.
const GraphPage = lazy(() => import("./graph/GraphPage"))

/**
 * Single-user desktop Studio (docs/adr/0002): no login, no tenants. The host
 * (vibechat-desktop Go process) serves this bundle same-origin and owns the
 * keys, folders, agent and preview; `LOCAL_USER` only scopes localStorage.
 */
function App() {
  const user = LOCAL_USER
  // The desktop app's server connection: a protocol mismatch shows the update screen instead of the Studio.
  const [conn, setConn] = createSignal<DesktopConnection | null>(null)
  void loadDesktopConnection(api.desktopConnection).then(setConn).catch(() => setConn(null))
  return (
    <HostProvider client={api}>
      <Show
        when={needsUpdate(conn()) && conn()}
        fallback={
          <Router>
            <Route path="/" component={() => <Projects user={user} />} />
            <Route path="/p/:id" component={() => <Studio user={user} />} />
            <Route path="/p/:id/settings/:section?" component={ProjectSettingsPage} />
            <Route path="/p/:id/content/:entry?" component={ContentPage} />
            <Route path="/p/:id/graph" component={GraphPage} />
            <Route path="/settings/:section?" component={SettingsPage} />
          </Router>
        }
      >
        {(c) => <UpdateScreen conn={c()} onChange={setConn} />}
      </Show>
    </HostProvider>
  )
}

void loadUiCatalog().then(() => {
  render(() => <App />, document.getElementById("root")!)
})
