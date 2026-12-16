import { createContext, useContext } from "react";
import { QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
export const base = import.meta.env.VITE_API_URL || "/api/v1";
export const cache = new QueryClient({
  defaultOptions: { queries: { retry: false } },
});
export async function api<T = unknown>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const r = await fetch(base + path, {
    credentials: "same-origin",
    method,
    headers: { "Content-Type": "application/json", "X-AgileFlow": "1" },
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    if (r.status === 401 && path != "/auth/login" && path != "/auth/me")
      cache.setQueryData(["user"], null);
    throw Error(
      (await r.json().catch(() => null))?.detail ||
        "Request failed (" + r.status + ")",
    );
  }
  return r.status === 204 ? (undefined as T) : await r.json();
}
export async function change(path: string, method = "POST", body?: unknown) {
  try {
    await api(path, method, body);
    if (path !== "/auth/logout") await cache.invalidateQueries();
    toast.success("Saved");
    return true;
  } catch (e) {
    toast.error((e as Error).message);
    return false;
  }
}
export type User = { id: number; name: string; email: string; role: string };
type Item = {
  id: number;
  title: string;
  description: string;
  status: string;
  priority: string;
  assignee_id: number | null;
  code: string;
};
export type Task = Item & {
  story_id: number;
  due: string | null;
  estimated: number;
  actual: number;
  position: number;
  finished: string | null;
};
export type Story = Item & {
  project_id: number;
  points: number;
  criteria: string;
};
export type Project = {
  id: number;
  key: string;
  name: string;
  description: string;
  status: string;
  start: string | null;
  target: string | null;
  owner_id: number;
  stories: Story[];
  tasks: Task[];
  members: User[];
  progress: number;
  activity: {
    id: number;
    actor_id: number;
    action: string;
    resource: string;
    created: string;
  }[];
};
export type Data = {
  projects: Project[];
  total: number;
  completed: number;
  overdue: number;
};
export type Editor = {
  kind: "project" | "story" | "task" | "member" | "profile";
  p?: Project;
  s?: Story;
  t?: Task;
};
export const Workspace = createContext<{
  data: Data;
  user: User;
  edit: (args: Editor) => void;
}>(null!);
export const useSpace = () => useContext(Workspace);
export const columns = ["To Do", "In Progress", "In Review", "Done"];
export const priorities = ["Low", "Medium", "High", "Critical"];
export const states = ["Planned", "Active", "On Hold", "Completed", "Archived"];
export const stories = ["Backlog", ...columns];
export const date = (d?: string | null) =>
  d
    ? new Date(d + (d.includes("T") ? "Z" : "T00:00:00")).toLocaleDateString(
        "en-US",
        { month: "short", day: "numeric" },
      )
    : "No date";
export const stamp = (d: string) => new Date(d + "Z").toLocaleString();
export const overdue = (t: Task) =>
  !!t.due &&
  t.due < new Date().toISOString().slice(0, 10) &&
  t.status != "Done";
export const matches = (q: string, ...strings: string[]) =>
  strings.join(" ").toLowerCase().includes(q.toLowerCase());
export const people = (ps: Project[]) => [
  ...new Map(ps.flatMap((p) => p.members).map((u) => [u.id, u])).values(),
];
