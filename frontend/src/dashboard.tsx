import { useState } from "react";
import { Link } from "react-router-dom";
import {
  AreaChart,
  Area,
  ResponsiveContainer,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
} from "recharts";
import {
  FolderKanban,
  Layers,
  ClipboardList,
  CircleCheck,
  Clock3,
  ArrowRight,
  Activity as Pulse,
} from "lucide-react";
import { columns, date, useSpace } from "./data";
import { Empty, Filter, Progress, ProjectIcon } from "./ui";
import { Activity, Team } from "./pages";
import { TaskRow } from "./board";
const colors = ["#94a3b8", "#6366f1", "#f5ae42", "#16b891"];
export function Dashboard() {
  const { data, user } = useSpace();
  const [range, set] = useState("7 days");
  const ps = data.projects,
    active = ps.filter((p) => p.status === "Active"),
    tasks = ps.flatMap((p) => p.tasks);
  const counts = [
    ps.length,
    active.length,
    ps.flatMap((p) => p.stories).length,
    data.total,
    data.completed,
    data.overdue,
  ];
  const breakdown = columns.map((name, i) => ({
    name,
    value: tasks.filter((t) => t.status === name).length,
    fill: colors[i],
  }));
  const days = parseInt(range);
  const trend = Array.from({ length: days }, (_, i) => {
    const d = new Date(Date.now() - (days - i - 1) * 86400000)
      .toISOString()
      .slice(0, 10);
    return {
      day: date(d),
      Completed: tasks.filter((t) => t.finished?.startsWith(d)).length,
    };
  });
  const mine = ps
    .flatMap((p) => p.tasks.map((t) => ({ p, t })))
    .filter(
      ({ t }) =>
        t.assignee_id === user.id &&
        t.status !== "Done" &&
        t.due &&
        t.due >= new Date().toISOString().slice(0, 10),
    )
    .sort((a, b) => a.t.due!.localeCompare(b.t.due!))
    .slice(0, 5);
  return (
    <div className="stack">
      <div className="stats">
        {[
          "Total projects",
          "Active projects",
          "User stories",
          "Total tasks",
          "Completed",
          "Overdue",
        ].map((x, i) => {
          const Icon = [
            FolderKanban,
            Pulse,
            Layers,
            ClipboardList,
            CircleCheck,
            Clock3,
          ][i];
          return (
            <div key={x} className={"panel stat c" + i}>
              <i>
                <Icon />
              </i>
              <strong>{counts[i]}</strong>
              <small>{x}</small>
            </div>
          );
        })}
      </div>
      <div className="split">
        <section className="panel">
          <div className="between">
            <h2>Task completion</h2>
            <Filter
              value={range}
              set={set}
              values={["7 days", "14 days", "30 days"]}
              label=""
              accessibleName="Completion period"
            />
          </div>
          {trend.some((d) => d.Completed) ? (
            <div className="chart">
              <ResponsiveContainer width="100%" height={210}>
                <AreaChart
                  data={trend}
                  margin={{ left: -25, right: 15, top: 14 }}
                >
                  <defs>
                    <linearGradient id="area" x1="0" y1="0" x2="0" y2="1">
                      <stop
                        offset="0%"
                        stopColor="#6366f1"
                        stopOpacity={0.32}
                      />
                      <stop
                        offset="100%"
                        stopColor="#6366f1"
                        stopOpacity={0.015}
                      />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    vertical={false}
                    stroke="var(--line)"
                    strokeDasharray="4 4"
                  />
                  <XAxis
                    dataKey="day"
                    axisLine={false}
                    tickLine={false}
                    minTickGap={12}
                  />
                  <YAxis
                    allowDecimals={false}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      background: "var(--surface)",
                      borderRadius: 10,
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="Completed"
                    stroke="#6366f1"
                    strokeWidth={3}
                    dot={{
                      r: 4,
                      fill: "#6366f1",
                      stroke: "white",
                      strokeWidth: 2,
                    }}
                    fill="url(#area)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <Empty>No completed tasks in this period</Empty>
          )}
        </section>
        <section className="panel">
          <h2>Tasks by status</h2>
          {tasks.length ? (
            <div className="donut">
              <div className="relative">
                <PieChart width={164} height={164}>
                  <Pie
                    data={breakdown.filter((b) => b.value)}
                    dataKey="value"
                    stroke="var(--surface)"
                    innerRadius={57}
                    outerRadius={77}
                    paddingAngle={2}
                    cornerRadius={4}
                  />
                </PieChart>
                <div className="center">
                  <strong>{tasks.length}</strong>
                  <small>Tasks</small>
                </div>
              </div>
              <div className="grow">
                {breakdown.map((b) => (
                  <div className="row my-4" key={b.name}>
                    <em style={{ background: b.fill }} />
                    {b.name}
                    <b className="ml-auto">{b.value}</b>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <Empty>No tasks yet</Empty>
          )}
        </section>
      </div>
      <section className="panel">
        <div className="between">
          <h2>Active projects</h2>
          <Link className="link row" to="/projects">
            View all <ArrowRight />
          </Link>
        </div>
        {active.map((p) => (
          <Link key={p.id} className="projectline" to={"/projects/" + p.id}>
            <ProjectIcon p={p} />
            <b>{p.name}</b>
            <small>{p.tasks.length} tasks</small>
            <Progress value={p.progress} />
            <small>Due {date(p.target)}</small>
          </Link>
        ))}
        {!active.length && <Empty>No active projects</Empty>}
      </section>
      <section className="panel">
        <h2>My upcoming tasks</h2>
        {mine.map(({ p, t }) => (
          <TaskRow key={t.id} t={t} p={p} />
        ))}
        {!mine.length && <Empty>No upcoming deadlines</Empty>}
      </section>
      <div className="pair">
        <Team />
        <Activity ps={ps} />
      </div>
    </div>
  );
}
