import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { toast } from "sonner";
import {
  api,
  cache,
  change,
  type Editor,
  useSpace,
  priorities,
  states,
  columns,
  stories,
} from "./data";
import { Brand } from "./ui";

export function Auth() {
  const [signup, set] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm<{ email: string; password: string; name?: string }>({
    shouldUnregister: true,
  });
  return (
    <main className="auth">
      <form
        className="panel"
        onSubmit={handleSubmit(async (data) => {
          const parsed = z
            .object({
              email: z.email(),
              password: z.string().min(8),
              name: z.string().trim().min(1).optional(),
            })
            .safeParse(data);
          if (!parsed.success) {
            toast.error(parsed.error.issues[0].message);
            return;
          }
          try {
            const user = await api(
              "/auth/" + (signup ? "register" : "login"),
              "POST",
              parsed.data,
            );
            toast.dismiss();
            cache.removeQueries({ predicate: (q) => q.queryKey[0] !== "user" });
            cache.setQueryData(["user"], user);
          } catch (e) {
            toast.error((e as Error).message);
          }
        })}
      >
        <Brand />
        <h1>{signup ? "Create an account" : "Sign in"}</h1>
        <p>Plan smarter. Collaborate better. Deliver faster.</p>
        {signup && (
          <label>
            Name
            <input required {...register("name")} />
          </label>
        )}
        <label>
          Email
          <input type="email" required {...register("email")} />
        </label>
        <label>
          Password
          <input
            type="password"
            required
            minLength={8}
            {...register("password")}
          />
        </label>
        <button className="primary" disabled={isSubmitting}>
          {signup ? "Register" : "Sign in"}
        </button>
        <button type="button" onClick={() => set(!signup)}>
          {signup ? "Back to sign in" : "Create account"}
        </button>
      </form>
    </main>
  );
}

export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  return (
    <Dialog.Root open onOpenChange={close}>
      <Dialog.Portal>
        <Dialog.Overlay className="shade" />
        <Dialog.Content aria-describedby={undefined} className="modal panel">
          <div className="between">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close aria-label="Close">
              <X />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function Form({ editor, close }: { editor: Editor; close: () => void }) {
  const { user } = useSpace();
  const { p, s, t, kind } = editor;
  const project = kind === "project",
    story = kind === "story",
    task = kind === "task";
  const obj = project ? p : story ? s : task ? t : undefined;
  const [busy, set] = useState(false);
  const endpoint = obj
    ? "/" + (story ? "stories" : kind + "s") + "/" + obj.id
    : project
      ? "/projects"
      : task
        ? "/stories/" + s?.id + "/tasks"
        : kind === "profile"
          ? "/auth/me"
          : "/projects/" + p?.id + (story ? "/stories" : "/members");
  const work = task ? t : s;
  const values: Record<string, unknown> = {
    ...(kind === "profile" ? user : obj),
  };
  const field = (
    name: string,
    label: string,
    type = "text",
    required = false,
  ) => (
    <label>
      {label}
      <input
        required={required}
        name={name}
        type={type}
        defaultValue={String(values[name] ?? (type === "number" ? 0 : ""))}
        min={type === "number" ? 0 : undefined}
        step={name === "points" ? 1 : "any"}
        maxLength={120}
        pattern={name === "key" ? "[A-Z][A-Z0-9]{1,9}" : undefined}
      />
    </label>
  );
  const select = (name: string, label: string, options: string[]) => (
    <label>
      {label}
      <select
        name={name}
        defaultValue={String(
          values[name] ??
            (name === "priority" ? "Medium" : project ? "Active" : options[0]),
        )}
      >
        {options.map((v) => (
          <option key={v}>{v}</option>
        ))}
      </select>
    </label>
  );
  return (
    <Modal
      close={close}
      title={
        kind === "member"
          ? "Add member"
          : kind === "profile"
            ? "Edit profile"
            : (obj ? "Edit " : "New ") +
              (story ? "user story" : kind) +
              (obj && !project ? " · " + work?.code : "")
      }
    >
      {!project && p && (
        <p>
          {p.name}
          {task && " / " + s?.title}
        </p>
      )}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const payload = Object.fromEntries(
            Array.from(new FormData(e.currentTarget), ([key, v]) => [
              key,
              v === "" &&
              ["start", "target", "due", "assignee_id"].includes(key)
                ? null
                : v,
            ]),
          );
          set(true);
          if (
            await change(
              endpoint,
              obj ? "PUT" : kind === "profile" ? "PATCH" : "POST",
              payload,
            )
          )
            close();
          else set(false);
        }}
      >
        {kind === "member" ? (
          field("email", "Registered email", "email", true)
        ) : kind === "profile" ? (
          field("name", "Name", "text", true)
        ) : (
          <>
            {project ? (
              <div className="pair">
                {field("name", "Project name", "text", true)}
                {field(
                  "key",
                  "Key (2–10 uppercase letters or digits)",
                  "text",
                  true,
                )}
              </div>
            ) : (
              field("title", "Title", "text", true)
            )}
            <label>
              Description
              <textarea
                name="description"
                maxLength={4000}
                defaultValue={obj?.description}
                placeholder={story ? "As a … I want … so that …" : ""}
              />
            </label>
            {story && (
              <label>
                Acceptance criteria
                <textarea name="criteria" defaultValue={s?.criteria} />
              </label>
            )}
            <div className="pair">
              {select(
                "status",
                "Status",
                project ? states : story ? stories : columns,
              )}
              {!project && select("priority", "Priority", priorities)}
              {!project && (
                <label>
                  Assignee
                  <select
                    name="assignee_id"
                    defaultValue={work?.assignee_id ?? ""}
                  >
                    <option value="">Unassigned</option>
                    {p?.members.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {story && field("points", "Story points", "number", true)}
              {task && (
                <>
                  {field("due", "Due date", "date")}
                  {field("estimated", "Estimated hours", "number", true)}
                  {field("actual", "Actual hours", "number", true)}
                </>
              )}
              {project && (
                <>
                  {field("start", "Start date", "date")}
                  {field("target", "Target date", "date")}
                </>
              )}
            </div>
          </>
        )}
        <div className="between">
          {obj && user.role === "Admin" && (
            <button
              className="danger"
              type="button"
              onClick={async () => {
                if (
                  confirm(
                    "Permanently delete this " +
                      kind +
                      " and all its children?",
                  ) &&
                  (await change(endpoint, "DELETE"))
                )
                  close();
              }}
            >
              Delete
            </button>
          )}
          <button disabled={busy} className="primary ml-auto">
            {kind === "member" ? "Add member" : "Save"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
