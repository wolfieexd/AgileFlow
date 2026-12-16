import { Layers, Search } from "lucide-react";
import { type User, type Project, columns, type Task, change } from "./data";
export function Brand() {
  return (
    <strong className="brand">
      <i>
        <Layers size={22} />
      </i>
      <span>AgileFlow</span>
    </strong>
  );
}
export function Avatar({ u }: { u?: User }) {
  return (
    <span
      title={u?.name || "Unassigned"}
      className={"avatar tone" + ((u?.id || 0) % 5)}
    >
      {u?.name
        .split(" ")
        .slice(0, 2)
        .map((x) => x[0])
        .join("")
        .toUpperCase() || "–"}
    </span>
  );
}
export function Badge({ value }: { value: string }) {
  return <span className={"badge " + value.replaceAll(" ", "")}>{value}</span>;
}
export function Progress({ value }: { value: number }) {
  return (
    <div className="row">
      <progress aria-label="Project completion" max={100} value={value} />
      {value}%
    </div>
  );
}
export function Filter({
  accessibleName,
  label,
  values,
  value,
  set,
}: {
  label: string;
  accessibleName?: string;
  values: string[];
  value: string;
  set: (s: string) => void;
}) {
  return (
    <select
      aria-label={accessibleName || label}
      value={value}
      onChange={(e) => set(e.target.value)}
    >
      {label && <option value="">{label}</option>}
      {values.map((x) => (
        <option key={x}>{x}</option>
      ))}
    </select>
  );
}
export function SearchBox({
  q,
  set,
  label = "Search tasks",
}: {
  q: string;
  set: (s: string) => void;
  label?: string;
}) {
  return (
    <label className="search">
      <Search />
      <input
        aria-label={label}
        placeholder={label}
        value={q}
        onChange={(e) => set(e.target.value)}
      />
    </label>
  );
}
export function Status({ t }: { t: Task }) {
  return (
    <select
      aria-label={"Status " + t.code}
      value={t.status}
      onChange={(e) =>
        change("/tasks/" + t.id + "/move", "PATCH", { status: e.target.value })
      }
    >
      {columns.map((x) => (
        <option key={x}>{x}</option>
      ))}
    </select>
  );
}
export function ProjectIcon({ p }: { p: Project }) {
  return <span className={"tile tone" + (p.id % 5)}>{p.key.slice(0, 2)}</span>;
}
export function Empty({
  children = "No items here yet.",
}: {
  children?: React.ReactNode;
}) {
  return <div className="empty">{children}</div>;
}
