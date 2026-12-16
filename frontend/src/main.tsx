import { lazy, Suspense, useState, Component, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Link,
  NavLink,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { Toaster } from "sonner";
import {
  Bell,
  Plus,
  LayoutDashboard,
  FolderKanban,
  ListChecks,
  Columns3,
  Users,
  ChartNoAxesCombined,
  Settings,
  Moon,
  Sun,
  PanelLeft,
  ChevronRight,
  ChevronDown,
  Menu,
  LogOut,
  Search,
  CalendarDays,
} from "lucide-react";
import {
  api,
  change,
  cache,
  type User,
  type Data,
  type Editor,
  Workspace,
  useSpace,
  matches,
} from "./data";
import { Auth, Form, Modal } from "./forms";
import { Brand, Avatar, SearchBox, Empty } from "./ui";
import { Projects, Team, Reports, Detail } from "./pages";
import { Tasks } from "./board";

const Dashboard = lazy(() =>
  import("./dashboard").then((m) => ({ default: m.Dashboard })),
);
import "@fontsource-variable/inter";
import "./style.css";

const pages = [
  "Overview",
  "Projects",
  "My Tasks",
  "Kanban Board",
  "Team",
  "Reports",
  "Settings",
];
const routes = [
  "/",
  "/projects",
  "/tasks",
  "/board",
  "/team",
  "/reports",
  "/settings",
];
const icons = [
  LayoutDashboard,
  FolderKanban,
  ListChecks,
  Columns3,
  Users,
  ChartNoAxesCombined,
  Settings,
];
function Finder({ close, create }: { close: () => void; create: boolean }) {
  const { data, user, edit } = useSpace();
  const [q, set] = useState("");
  const results = data.projects
    .flatMap((p) => [
      (create || matches(q, p.key, p.name)) && (
        <button key={"p" + p.id} onClick={() => edit({ kind: "story", p })}>
          {create ? "New story · " : ""}
          {p.name}
          {!create && " · Add story"}
        </button>
      ),
      !create && matches(q, p.key, p.name) && (
        <Link key={"l" + p.id} onClick={close} to={"/projects/" + p.id}>
          Open {p.name}
        </Link>
      ),
      ...p.stories.flatMap((s) => [
        (create || matches(q, s.code, s.title)) && (
          <button
            key={s.code}
            onClick={() => edit({ kind: create ? "task" : "story", p, s })}
          >
            {create ? "New task · " : ""}
            {p.key} / {s.title}
          </button>
        ),
        ...p.tasks
          .filter(
            (t) =>
              !create && t.story_id === s.id && matches(q, t.code, t.title),
          )
          .map((t) => (
            <button
              key={t.code}
              onClick={() => edit({ kind: "task", p, s, t })}
            >
              {t.code} · {t.title}
            </button>
          )),
      ]),
    ])
    .filter(Boolean);
  return (
    <Modal title={create ? "Quick create" : "Search workspace"} close={close}>
      {!create ? (
        <SearchBox label="Projects, stories and tasks" q={q} set={set} />
      ) : (
        user.role === "Admin" && (
          <button className="primary" onClick={() => edit({ kind: "project" })}>
            New project
          </button>
        )
      )}
      <div className="results">
        {results.length ? results : <Empty>No matching work items</Empty>}
      </div>
    </Modal>
  );
}
function Notifications() {
  const { user } = useSpace();
  const notes = useQuery({
    queryKey: ["notifications", user.id],
    queryFn: () =>
      api<{ id: number; message: string; read: boolean }[]>("/notifications"),
    refetchInterval: 15000,
  });
  const unread = notes.data?.filter((n) => !n.read).length;
  return (
    <details className="pop">
      <summary aria-label="Notifications">
        <Bell />
        {!!unread && <sup>{unread}</sup>}
      </summary>
      <div className="panel results">
        <button
          className="link"
          onClick={() => change("/notifications/read-all")}
        >
          Mark all as read
        </button>
        {notes.data?.map((n) => (
          <button
            key={n.id}
            disabled={n.read}
            onClick={() => change("/notifications/" + n.id + "/read", "PATCH")}
          >
            {n.message}
          </button>
        ))}
        {!notes.data?.length && (
          <Empty>{notes.error?.message || "No notifications"}</Empty>
        )}
      </div>
    </details>
  );
}
function Shell({ user, data }: { user: User; data: Data }) {
  const [editor, open] = useState<Editor>(),
    [menu, set] = useState(""),
    [compact, toggle] = useState(false),
    [mobile, show] = useState(false),
    [dark, theme] = useState(localStorage.theme === "dark");
  const [pid, pick] = useState(0);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [, path, id, tab] = pathname.split("/");
  const i = Math.max(0, routes.indexOf("/" + path));
  const p =
    data.projects.find((p) => p.id === Number(id || pid)) ||
    (!id ? data.projects[0] : undefined);
  function edit(e: Editor) {
    set("");
    open(e);
  }
  async function logout() {
    if (await change("/auth/logout")) {
      cache.clear();
      navigate("/");
      location.reload();
    }
  }
  return (
    <Workspace.Provider value={{ user, data, edit }}>
      <div
        className={
          "shell " + (compact ? "compact " : "") + (mobile ? "mobile" : "")
        }
        onClick={(e) =>
          document.querySelectorAll("details.pop[open]").forEach((x) => {
            if (!x.contains(e.target as Node)) x.removeAttribute("open");
          })
        }
      >
        {mobile && (
          <button
            aria-label="Dismiss navigation"
            className="shade"
            onClick={() => show(false)}
          />
        )}
        <aside>
          <Brand />
          <small>Workspace</small>
          {pages.map((page, j) => {
            const Icon = icons[j];
            return (
              <NavLink
                key={page}
                title={page}
                to={routes[j]}
                onClick={() => show(false)}
              >
                <Icon />
                <span>{page}</span>
              </NavLink>
            );
          })}
          <button
            className="mt-auto collapseBtn"
            onClick={() => toggle(!compact)}
            aria-label="Collapse sidebar"
          >
            <PanelLeft />
            <span>Collapse sidebar</span>
          </button>
          <Link className="profile" to="/settings" onClick={() => show(false)}>
            <Avatar u={user} />
            <span>
              {user.name}
              <small>{user.role}</small>
            </span>
          </Link>
        </aside>
        <main>
          <header>
            <button
              aria-label="Menu"
              className="hamb"
              onClick={() => show(true)}
            >
              <Menu />
            </button>
            <div className="row crumbs">
              <Link to={id ? "/projects" : "/"}>
                {id ? "Projects" : "Workspace"}
              </Link>
              <ChevronRight />
              {id ? p?.key : pages[i]}
            </div>
            <button
              className="finder ml-auto"
              aria-label="Search workspace"
              onClick={() => set("search")}
            >
              <Search />
              <span>Search workspace</span>
            </button>
            <button
              aria-label="Create"
              className="primary"
              onClick={() => set("create")}
            >
              <Plus />
              <span>Create</span>
            </button>
            <button
              aria-label="Toggle theme"
              onClick={() => {
                localStorage.theme = dark ? "light" : "dark";
                document.documentElement.classList.toggle("dark", !dark);
                theme(!dark);
              }}
            >
              {dark ? <Sun /> : <Moon />}
            </button>
            <Notifications />
            <details className="pop">
              <summary aria-label="Profile">
                <Avatar u={user} />
                <ChevronDown />
              </summary>
              <div className="panel results">
                <button onClick={() => edit({ kind: "profile" })}>
                  Edit profile
                </button>
                <button onClick={logout}>
                  <LogOut />
                  Sign out
                </button>
              </div>
            </details>
          </header>
          <div className="content">
            {id ? (
              p ? (
                <Detail p={p} tab={tab || "Overview"} />
              ) : (
                <Link className="link" to="/projects">
                  Return to projects
                </Link>
              )
            ) : (
              <>
                <div className="between wrap heading">
                  <div>
                    <h1>{pages[i]}</h1>
                    {i === 0 && (
                      <p>
                        Welcome back, {user.name.split(" ")[0]}. Here's your
                        team's progress.
                      </p>
                    )}
                  </div>
                  {i === 0 && (
                    <small className="row">
                      <CalendarDays />
                      {new Date().toLocaleDateString("en-US", {
                        weekday: "short",
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      })}
                    </small>
                  )}
                  {(i === 3 || i === 5) && p && (
                    <select
                      aria-label="Project"
                      value={p.id}
                      onChange={(e) => pick(+e.target.value)}
                    >
                      {data.projects.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                {i === 0 ? (
                  <Suspense fallback={<p role="status">Loading overview…</p>}>
                    <Dashboard />
                  </Suspense>
                ) : i === 1 ? (
                  <Projects />
                ) : i === 2 ? (
                  <Tasks />
                ) : i === 4 ? (
                  <Team />
                ) : i === 6 ? (
                  <div className="panel stack">
                    <h2>{user.name}</h2>
                    <p>
                      {user.email} · {user.role}
                    </p>
                    <button
                      className="link"
                      onClick={() => edit({ kind: "profile" })}
                    >
                      Edit profile
                    </button>
                    <button onClick={logout}>
                      <LogOut />
                      Sign out
                    </button>
                  </div>
                ) : !p ? (
                  <Empty>Join a project to get started.</Empty>
                ) : i === 3 ? (
                  <Tasks key={p.id} p={p} />
                ) : (
                  <Reports p={p} />
                )}
              </>
            )}
          </div>
        </main>
      </div>
      {menu && <Finder create={menu === "create"} close={() => set("")} />}
      {editor && <Form editor={editor} close={() => open(undefined)} />}
    </Workspace.Provider>
  );
}
function App() {
  const user = useQuery({
    queryKey: ["user"],
    queryFn: () =>
      api<User | null>("/auth/session").catch((e) => {
        if (e.message === "Sign in to continue") return null;
        throw e;
      }),
  });
  const dashboard = useQuery({
    queryKey: ["dashboard", user.data?.id],
    queryFn: () => api<Data>("/dashboard"),
    enabled: !!user.data,
  });
  if (user.error || (user.data && dashboard.error))
    return (
      <Empty>
        {(user.error || dashboard.error)?.message}
        <button onClick={() => cache.invalidateQueries()}>Retry</button>
      </Empty>
    );
  if (user.data === null) return <Auth />;
  if (!user.data || !dashboard.data)
    return (
      <div role="status" className="panel m-10 animate-pulse">
        Loading workspace…
      </div>
    );
  return <Shell key={user.data.id} data={dashboard.data} user={user.data} />;
}
class Boundary extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <a href="/">Reload workspace</a>
    ) : (
      this.props.children
    );
  }
}
document.documentElement.classList.toggle(
  "dark",
  localStorage.theme === "dark",
);
createRoot(document.getElementById("root")!).render(
  <Boundary>
    <QueryClientProvider client={cache}>
      <BrowserRouter>
        <App />
        <Toaster richColors />
      </BrowserRouter>
    </QueryClientProvider>
  </Boundary>,
);
