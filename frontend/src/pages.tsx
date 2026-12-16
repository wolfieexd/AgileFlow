import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Download, Plus, Pencil, ArrowUpRight } from "lucide-react";
import {
  type Project,
  type User,
  useSpace,
  api,
  base,
  change,
  stamp,
  date,
  matches,
  states,
  people,
} from "./data";
import {
  Avatar,
  Badge,
  Empty,
  Filter,
  Progress,
  ProjectIcon,
  SearchBox,
} from "./ui";
import { Modal } from "./forms";
import { Backlog, Tasks } from "./board";

export function Projects() {
  const { data, user, edit } = useSpace();
  const [q, set] = useState(""),
    [status, state] = useState(""),
    [sort, order] = useState("Newest");
  const list = data.projects
    .filter(
      (p) =>
        matches(q, p.name, p.key, p.description) &&
        (!status || p.status === status),
    )
    .sort((a, b) =>
      sort === "Name"
        ? a.name.localeCompare(b.name)
        : sort === "Progress"
          ? b.progress - a.progress
          : b.id - a.id,
    );
  return (
    <>
      <div className="row toolbar wrap">
        <SearchBox label="Search projects" q={q} set={set} />
        <Filter
          label="All statuses"
          values={states}
          value={status}
          set={state}
        />
        <Filter
          label=""
          accessibleName="Sort projects"
          values={["Newest", "Name", "Progress"]}
          value={sort}
          set={order}
        />
        {user.role === "Admin" && (
          <button
            className="primary ml-auto"
            onClick={() => edit({ kind: "project" })}
          >
            <Plus />
            New project
          </button>
        )}
      </div>
      <div className="cards">
        {list.map((p) => (
          <Link className="panel project" key={p.id} to={"/projects/" + p.id}>
            <div className="between">
              <ProjectIcon p={p} />
              <Badge value={p.status} />
              <ArrowUpRight />
            </div>
            <h2>{p.name}</h2>
            <small>
              {p.key} · Owner {p.members.find((u) => u.id === p.owner_id)?.name}
            </small>
            <p>{p.description}</p>
            <Progress value={p.progress} />
            <small>
              {p.stories.length} stories · {p.tasks.length} tasks · Target{" "}
              {date(p.target)}
            </small>
            <div className="faces">
              {p.members.map((u) => (
                <Avatar u={u} key={u.id} />
              ))}
            </div>
          </Link>
        ))}
      </div>
      {!list.length && (
        <Empty>
          No projects found. Create one or ask an admin to add you by email.
        </Empty>
      )}
    </>
  );
}

export function Team({ p }: { p?: Project }) {
  const { data, user, edit } = useSpace();
  const [active, show] = useState<User>();
  const ps = p ? [p] : data.projects;
  const admin = p && user.role === "Admin";
  return (
    <div className="panel">
      <div className="between">
        <h2>Team workload</h2>
        {admin && (
          <button
            className="primary"
            onClick={() => edit({ kind: "member", p })}
          >
            <Plus />
            Add member
          </button>
        )}
      </div>
      {people(ps).map((u) => {
        const all = ps
          .flatMap((x) => x.tasks)
          .filter((t) => t.assignee_id === u.id);
        const done = all.filter((t) => t.status === "Done").length;
        return (
          <div className="line wrap" key={u.id}>
            <Avatar u={u} />
            <button className="grow block text-left" onClick={() => show(u)}>
              {u.name}
              <small>
                {u.role}
                {p?.owner_id === u.id ? " · Owner" : ""}
              </small>
            </button>
            <small>
              {all.length} assigned · {done} done
            </small>
            <Badge value={all.length - done + " open"} />
            {admin && p.owner_id !== u.id && (
              <button
                className="danger"
                onClick={() =>
                  confirm("Remove " + u.name + " and clear assignments?") &&
                  change("/projects/" + p.id + "/members/" + u.id, "DELETE")
                }
              >
                Remove
              </button>
            )}
          </div>
        );
      })}
      {!ps.length && <Empty />}
      {active && (
        <Modal close={() => show(undefined)} title={active.name}>
          <p>
            {active.email} · {active.role}
          </p>
          <h3>Shared projects</h3>
          {ps
            .filter((x) => x.members.some((u) => u.id === active.id))
            .map((x) => (
              <p key={x.id}>{x.name}</p>
            ))}
        </Modal>
      )}
    </div>
  );
}
export function Activity({ ps }: { ps: Project[] }) {
  const events = ps
    .flatMap((p) => p.activity.map((a) => ({ a, p })))
    .sort((x, y) => y.a.id - x.a.id)
    .slice(0, ps.length === 1 ? 30 : 6);
  return (
    <div className="panel">
      <h2>Recent activity</h2>
      {events.map(({ a, p }) => {
        const u = p.members.find((u) => u.id === a.actor_id);
        return (
          <div className="line" key={a.id}>
            <Avatar u={u} />
            <div>
              <b>{u?.name || "Former member"}</b> · {a.action} · {a.resource}
              <small>
                {p.key} · {stamp(a.created)}
              </small>
            </div>
          </div>
        );
      })}
      {!events.length && <Empty />}
    </div>
  );
}
type Job = {
  id: number;
  project_id: number;
  status: string;
  attempts: number;
  created: string;
  completed: string | null;
  error: string | null;
  retry_at: string | null;
};
export function Reports({ p }: { p: Project }) {
  const { user } = useSpace();
  const jobs = useQuery({
    queryKey: ["jobs", user.id],
    queryFn: () => api<Job[]>("/jobs"),
    refetchInterval: (q) =>
      q.state.data?.some((j) => !["FAILED", "COMPLETED"].includes(j.status))
        ? 1500
        : false,
  });
  const list = jobs.data?.filter((j) => j.project_id === p.id);
  return (
    <div className="panel">
      <div className="between wrap">
        <h2>Report history</h2>
        <button
          className="primary"
          onClick={() => change("/projects/" + p.id + "/reports")}
        >
          Generate report
        </button>
      </div>
      {jobs.error ? (
        <Empty>{jobs.error.message}</Empty>
      ) : !list ? (
        <p>Loading…</p>
      ) : !list.length ? (
        <Empty>Generate a CSV snapshot of this project.</Empty>
      ) : (
        list.map((j) => (
          <div key={j.id} className="line wrap">
            <div className="grow">
              Progress report #{j.id}
              <small>
                Created {stamp(j.created)} · Attempts {j.attempts}/3
              </small>
              {j.completed && <small>Finished {stamp(j.completed)}</small>}
              {j.error && (
                <p className="danger">
                  {j.error} {j.retry_at && "· Retry " + stamp(j.retry_at)}
                </p>
              )}
            </div>
            <Badge value={j.status} />
            {j.status === "FAILED" && (
              <button onClick={() => change("/jobs/" + j.id + "/retry")}>
                Retry
              </button>
            )}
            {j.status === "COMPLETED" && (
              <a
                className="row link"
                href={base + "/jobs/" + j.id + "/download"}
              >
                <Download />
                Download CSV
              </a>
            )}
          </div>
        ))
      )}
    </div>
  );
}

export function Detail({ p, tab }: { p: Project; tab: string }) {
  const { edit, user } = useSpace();
  return (
    <>
      <div className="between wrap">
        <div className="row">
          <ProjectIcon p={p} />
          <h1>{p.name}</h1>
        </div>
        {user.role === "Admin" && (
          <button
            className="outlineBtn"
            onClick={() => edit({ kind: "project", p })}
          >
            <Pencil />
            Edit project
          </button>
        )}
      </div>
      <nav className="tabs">
        {["Overview", "Backlog", "Kanban", "Team", "Activity", "Reports"].map(
          (x) => (
            <Link
              className={x === tab ? "selected" : ""}
              key={x}
              to={"/projects/" + p.id + "/" + x}
            >
              {x}
            </Link>
          ),
        )}
      </nav>
      {tab === "Overview" ? (
        <div className="stack">
          <div className="panel">
            <div className="between">
              <h2>{p.key} · Project progress</h2>
              <Badge value={p.status} />
            </div>
            <p>{p.description}</p>
            <Progress value={p.progress} />
            <p>
              {p.stories.length} stories · {p.tasks.length} tasks ·{" "}
              {date(p.start)} – {date(p.target)}
            </p>
            <Link className="link" to={"/projects/" + p.id + "/Backlog"}>
              Open backlog →
            </Link>
          </div>
          <Team p={p} />
        </div>
      ) : tab === "Backlog" ? (
        <Backlog p={p} />
      ) : tab === "Kanban" ? (
        <Tasks p={p} />
      ) : tab === "Team" ? (
        <Team p={p} />
      ) : tab === "Reports" ? (
        <Reports p={p} />
      ) : (
        <Activity ps={[p]} />
      )}
    </>
  );
}
