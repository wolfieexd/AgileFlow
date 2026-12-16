import { useState } from "react";
import {
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  useDraggable,
  useDroppable,
  type DragEndEvent,
} from "@dnd-kit/core";
import { CalendarDays, GripVertical, Plus } from "lucide-react";
import {
  type Task,
  type Project,
  type Data,
  useSpace,
  cache,
  columns,
  date,
  overdue,
  priorities,
  matches,
  people,
  api,
} from "./data";
import { Avatar, Badge, Empty, Filter, SearchBox, Status } from "./ui";
import { toast } from "sonner";

export function TaskRow({ p, t }: { p: Project; t: Task }) {
  const { edit } = useSpace();
  const s = p.stories.find((s) => s.id === t.story_id);
  return (
    <div className="line wrap">
      <Avatar u={p.members.find((u) => u.id === t.assignee_id)} />
      <button
        className="grow text-left block"
        onClick={() => edit({ kind: "task", p, s, t })}
      >
        {t.title}
        <small>
          {p.key} / {s?.title} / {t.code}
        </small>
      </button>
      <Badge value={t.priority} />
      <span className={overdue(t) ? "danger" : ""}>{date(t.due)}</span>
      <Status t={t} />
    </div>
  );
}

function Card({ t, p }: { t: Task; p: Project }) {
  const { edit } = useSpace();
  const s = p.stories.find((s) => s.id === t.story_id);
  const drag = useDraggable({ id: t.id });
  const drop = useDroppable({ id: t.id });
  return (
    <div ref={drop.setNodeRef} className={drop.isOver ? "target" : ""}>
      <article
        className="panel task"
        ref={drag.setNodeRef}
        style={
          drag.transform
            ? {
                transform:
                  "translate(" +
                  drag.transform.x +
                  "px," +
                  drag.transform.y +
                  "px)",
                zIndex: 5,
              }
            : undefined
        }
      >
        <div className="between">
          <small>{t.code}</small>
          <Badge value={t.priority} />
          <button
            aria-label={"Move " + t.code}
            className="grip"
            {...drag.listeners}
            {...drag.attributes}
          >
            <GripVertical />
          </button>
        </div>
        <button
          className="block text-left"
          onClick={() => edit({ kind: "task", p, s, t })}
        >
          {t.title}
          <small>{s?.title}</small>
        </button>
        <div className="between">
          <small className={overdue(t) ? "danger row" : "row"}>
            <CalendarDays />
            {date(t.due)}
          </small>
          <Avatar u={p.members.find((u) => u.id === t.assignee_id)} />
        </div>
        <Status t={t} />
      </article>
    </div>
  );
}
function Column({
  status,
  items,
  p,
}: {
  status: string;
  items: Task[];
  p: Project;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  return (
    <section ref={setNodeRef} className={"lane " + (isOver ? "target" : "")}>
      <div className="row">
        <Badge value={status} />
        {items.length}
      </div>
      {items.map((t) => (
        <Card t={t} p={p} key={t.id} />
      ))}
      {!items.length && <Empty>Drop a task here</Empty>}
    </section>
  );
}

export function Tasks({ p }: { p?: Project }) {
  const { user, data, edit } = useSpace();
  const [q, set] = useState(""),
    [priority, rank] = useState(""),
    [status, state] = useState(""),
    [who, assign] = useState(""),
    [when, period] = useState("");
  const [moving, lock] = useState(false);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
  );
  const ps = p ? [p] : data.projects;
  const items = ps
    .flatMap((project) => project.tasks.map((t) => ({ project, t })))
    .filter(
      ({ t, project }) =>
        matches(q, t.title, t.code, project.name, t.description) &&
        (!priority || t.priority === priority) &&
        (p
          ? !who || String(t.assignee_id) === who
          : t.assignee_id === user.id &&
            (!status || t.status === status) &&
            (!when ||
              (when === "Overdue"
                ? overdue(t)
                : when === "Completed"
                  ? t.status === "Done"
                  : t.due && !overdue(t) && t.status !== "Done"))),
    );
  async function move({ active, over }: DragEndEvent) {
    if (!p || !over || over.id === active.id || moving) return;
    const task = p.tasks.find((t) => t.id === active.id);
    if (!task) return;
    const before = p.tasks.find((t) => t.id === over.id);
    if (!before && !columns.includes(String(over.id))) return;
    const status = before?.status ?? String(over.id);
    const rest = p.tasks.filter((t) => t !== task);
    rest.splice(before ? rest.indexOf(before) : rest.length, 0, {
      ...task,
      status,
    });
    lock(true);
    await cache.cancelQueries({ queryKey: ["dashboard", user.id] });
    cache.setQueryData<Data>(["dashboard", user.id], {
      ...data,
      projects: data.projects.map((x) => (x === p ? { ...p, tasks: rest } : x)),
    });
    try {
      await api("/tasks/" + task.id + "/move", "PATCH", {
        status,
        before: before?.id,
      });
    } catch (e) {
      cache.setQueryData(["dashboard", user.id], data);
      toast.error((e as Error).message);
    } finally {
      await cache.invalidateQueries({ queryKey: ["dashboard", user.id] });
      lock(false);
    }
  }
  return (
    <>
      <div className="row wrap toolbar">
        <SearchBox q={q} set={set} />
        <Filter
          label="All priorities"
          values={priorities}
          value={priority}
          set={rank}
        />
        {p ? (
          <>
            <select
              aria-label="Assignee"
              value={who}
              onChange={(e) => assign(e.target.value)}
            >
              <option value="">All assignees</option>
              {people(ps).map((u) => (
                <option value={u.id} key={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Add task to story"
              value=""
              onChange={(e) =>
                edit({
                  kind: "task",
                  p,
                  s: p.stories.find((s) => s.id === +e.target.value),
                })
              }
            >
              <option value="" disabled>
                + Task under story…
              </option>
              {p.stories.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
          </>
        ) : (
          <>
            <Filter
              label="All statuses"
              values={columns}
              value={status}
              set={state}
            />
            <Filter
              label="All dates"
              values={["Upcoming", "Overdue", "Completed"]}
              value={when}
              set={period}
            />
          </>
        )}
      </div>
      {p ? (
        <DndContext sensors={sensors} onDragEnd={move}>
          <div className="board">
            {columns.map((c) => (
              <Column
                key={c}
                status={c}
                p={p}
                items={items.map((x) => x.t).filter((t) => t.status === c)}
              />
            ))}
          </div>
        </DndContext>
      ) : (
        <div className="panel">
          {items
            .sort((a, b) => (a.t.due || "z").localeCompare(b.t.due || "z"))
            .map(({ project, t }) => (
              <TaskRow key={t.id} p={project} t={t} />
            ))}
          {!items.length && <Empty>No matching tasks</Empty>}
        </div>
      )}
    </>
  );
}

export function Backlog({ p }: { p: Project }) {
  const [q, set] = useState(""),
    [status, state] = useState("");
  const { edit } = useSpace();
  const list = p.stories.filter(
    (s) =>
      matches(q, s.code, s.title, s.description) &&
      (!status || status === s.status),
  );
  return (
    <>
      <div className="row toolbar wrap">
        <SearchBox q={q} set={set} label="Search stories" />
        <Filter
          label="All statuses"
          values={["Backlog", ...columns]}
          value={status}
          set={state}
        />
        <button className="primary" onClick={() => edit({ kind: "story", p })}>
          <Plus />
          New story
        </button>
      </div>
      {list.map((s) => {
        const tasks = p.tasks.filter((t) => t.story_id === s.id);
        return (
          <details className="panel mb-3" key={s.id}>
            <summary>
              {s.code} · {s.title} <Badge value={s.status} />{" "}
              <small>
                {tasks.filter((t) => t.status === "Done").length}/{tasks.length}{" "}
                done · {s.points} pts
              </small>
            </summary>
            <p>{s.description}</p>
            <p>{s.criteria}</p>
            <div className="row wrap">
              <button
                className="outlineBtn"
                onClick={() => edit({ kind: "story", p, s })}
              >
                Edit story
              </button>
              <button
                className="primary"
                onClick={() => edit({ kind: "task", p, s })}
              >
                <Plus />
                Add task
              </button>
            </div>
            {tasks.map((t) => (
              <TaskRow key={t.id} p={p} t={t} />
            ))}
          </details>
        );
      })}
      {!list.length && (
        <Empty>No matching stories. Add a story to start planning tasks.</Empty>
      )}
    </>
  );
}
