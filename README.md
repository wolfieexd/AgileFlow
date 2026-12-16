# AgileFlow

AgileFlow helps software teams of 3–10 people plan projects, break user stories into tasks and track delivery. A background worker generates downloadable CSV reports while the team continues working.

![AgileFlow dashboard showing task completion, status distribution and active projects](docs/dashboard.png)

[Kanban board in dark mode](docs/board.png) · [Mobile dashboard](docs/mobile.png)

## Video Demonstration

[Download the narrated project walkthrough (MP4)](https://github.com/wolfieexd/AgileFlow/releases/download/v1.0.0/AgileFlow_Demo.mp4)

The demonstration covers the application workflow, technology stack,
project hierarchy, Kanban board, asynchronous report generation,
failure recovery, API documentation and security.

## Key features

- Organize projects by owner, membership, status and target date.
- Define acceptance criteria and story points, then assign tasks with priorities, due dates and estimated and actual hours.
- Move tasks on a persistent Kanban board by dragging cards or using a status selector.
- Search across projects, filter personal tasks and review team workload, activity and notifications.
- Generate progress reports, track attempts and retry failed jobs.

## Quick start with Docker

Install Docker with Compose v2 or later. From the repository root, with ports 5173 and 8000 free, run

```sh
docker compose up -d --build
docker compose exec api python seed.py
```

The second command is optional and **only for local demos**. Run it before registering any accounts. It skips databases that already contain users. Compose migrates the database before starting the API and worker. Stop with `docker compose down` to retain the named data volume.

### Demo credentials

Open [AgileFlow](http://127.0.0.1:5173). The seed creates five users, three projects, nine stories and 27 tasks. Both accounts below use the demo password `DemoFlow!27`.

| Role | Email |
| --- | --- |
| Admin | alex@example.com |
| Member | priya@example.com |

Without demo data, the first registered user becomes Admin and subsequent users become Members. Create the first account privately.

### Manual setup

<details>
<summary>Windows PowerShell, Linux and macOS</summary>

Use Python 3.11, Node.js 22.14 or later in the 22 series, and npm. Stop Docker Compose first. Start each terminal from the repository root. Skip the seed command for an empty workspace.

**Windows PowerShell, terminal 1**

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe seed.py
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

**Windows PowerShell, terminal 2**

```powershell
cd backend
.\.venv\Scripts\python.exe -m app.worker
```

**Linux or macOS, terminal 1**

```sh
cd backend
python3.11 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m alembic upgrade head
.venv/bin/python seed.py
.venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

**Linux or macOS, terminal 2**

```sh
cd backend
.venv/bin/python -m app.worker
```

**Terminal 3 on either platform** (use npm.cmd on Windows if PowerShell blocks npm.ps1)

```sh
cd frontend
npm ci
npm run dev -- --host 127.0.0.1 --strictPort
```

Open the same frontend URL as above. Stop each process with Ctrl+C. Manual setup uses `backend/agile.db`, separate from Docker storage.

</details>

### Configuration

Local defaults need no API keys. Compose reads an optional root `.env` based on [.env.example](.env.example). For manual runs, set variables in the shell. Use the same `DB_PATH` for migrations, seed, API and worker. Setting `ENVIRONMENT` to anything except `development` disables seeding. The frontend uses the same-origin `VITE_API_URL` path, defaulting to `/api/v1`.

## Technology stack and architecture

| Layer | Technologies |
| --- | --- |
| Frontend | React, TypeScript, Vite, Tailwind CSS, Radix UI, React Router, TanStack Query, React Hook Form, Zod, Recharts, dnd-kit |
| Backend | Python, FastAPI, Pydantic, SQLAlchemy, Alembic, SQLite |
| Delivery and testing | Docker Compose, Nginx, GitHub Actions, Pytest, Playwright |

The browser sends REST requests through Vite or Nginx. FastAPI validates inputs and checks project membership before SQLAlchemy commits changes. A separate Python worker shares the same SQLite database.

**Project → User story → Task** is enforced by foreign keys. Project progress is the rounded percentage of completed tasks, or zero for an empty project. Story status stays under manual control so product acceptance can follow implementation.

[Architecture diagram](docs/ARCHITECTURE.md) · [Database schema and ER diagram](docs/DATABASE.md)

## API documentation

[API guide and examples](docs/API.md) · [Swagger UI](http://127.0.0.1:8000/docs) · [ReDoc](http://127.0.0.1:8000/redoc) · [Health check](http://127.0.0.1:8000/health)

In Swagger, select **Authorize**, enter `1` for `X-AgileFlow`, then execute `POST /api/v1/auth/login`. The browser retains the session cookie.

## Asynchronous reports

`POST /api/v1/projects/{id}/reports` returns HTTP 202 and a persistent job ID. The worker claims a 60-second lease, reads a consistent project snapshot and saves the CSV, notification and final status together. A unique job reference prevents duplicate results.

Transient errors retry after 5 and 10 seconds, for three attempts total. Another worker can reclaim an expired lease. Revoked membership ends processing immediately. Manual retries create a new job and preserve the failed history. See the [workflow and recovery diagrams](docs/ASYNC_WORKFLOW.md).

## Testing

The local audit passed 12 backend tests, the Chrome end-to-end workflow, ESLint, TypeScript checks and the production build. Tests cover project isolation, concurrent job claims, recovery, board persistence and CSV contents.

| Directory | Command |
| --- | --- |
| `backend` with the virtual environment active | `python -m pytest -q` |
| `frontend` after `npm ci` | `npm run lint` and `npm run build` |
| `frontend` with Chrome and a disposable seeded stack running | `npm test` |

See [testing instructions and scope](docs/TESTING.md) for prerequisites and untested environments.

## Design decisions and tradeoffs

- **React and TypeScript** let the backlog, board and dashboard share typed controls. Client types can drift from FastAPI's OpenAPI schema. Generating a client would help if the API changes frequently.
- **A modular monolith** keeps REST handlers, authorization and business rules together. SQLAlchemy sessions and Alembic provide explicit transactions and versioned schema changes. The dashboard fetches one authorized snapshot for local filtering, which increases payload size as projects grow.
- **SQLite with WAL** keeps installation simple and lets readers coexist with a writer. A database queue avoids a separate broker. Polling runs only while report jobs are active, trading a short delay for simpler recovery after reload.
- **Board moves** renumber the destination column in one transaction. This keeps ordering predictable at small scale but writes more rows than fractional positions would on large boards.

## Security considerations

- Argon2id hashes salted passwords after input trimming. Signed HS256 JWTs expire after two hours. Logout invalidates all sessions for that account. The default random signing key changes on API restart. For stable sessions, supply a private, high-entropy `JWT_SECRET` of at least 32 characters. Set `HTTPS=1` behind TLS.
- Same-origin requests, HttpOnly cookies with SameSite Strict and the required write header reduce cross-site request risk. Pydantic bounds inputs, SQLAlchemy binds query values and React renders user text without raw HTML. Writes reject chunked bodies and declared sizes above 64 KiB.
- The API resolves parent records and checks membership for work items, jobs and downloads. Admins manage projects, membership and deletions. Members can edit work and read reports in their projects. Teammates can see account emails. Revoking access cannot retract downloaded files.
- CSV fields are quoted and formula-like text receives a leading apostrophe. Import behavior varies by spreadsheet application. Treat exports as untrusted.
- **Use this setup on a trusted local host.** Registration is open. The in-process login limit of 20 failures per minute per observed address can group users behind a proxy. Before public deployment, restrict registration and docs, verify email, enforce TLS and proxy rate limits, add security headers, rotate keys, review dependencies and logs, encrypt backups and monitor the worker.

## Known limitations

SQLite permits one writer at a time. Concurrent edits use the last saved value. The UTC completion trend counts currently completed tasks by their latest completion date, so reopening a task changes past totals. The notification menu shows up to 100 entries. Reports reflect processing time and remain stored without automatic expiry.

## Future improvements

Priorities include paginated work views, automated backups, report retention and worker monitoring. Higher write concurrency would justify PostgreSQL. Distributed exports or live collaboration could justify a dedicated queue or push updates. Sprint planning would extend the current backlog.

## AI Usage

AI-assisted development tools, including OpenAI Codex, were used for architecture planning, code generation, debugging, test development, and documentation. The application was developed with an emphasis on functional correctness, maintainability, security, and practical engineering decisions.

## Author

**Sujan S**  
B.Tech Computer Science and Engineering, graduating batch 2027  
SRM Institute of Science and Technology, Ramapuram, Chennai
