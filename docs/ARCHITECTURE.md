# Architecture

```mermaid
flowchart LR
 Browser[React and Router] -->|same origin| Proxy[Vite or Nginx]
 Proxy -->|JSON and session cookie| API[FastAPI]
 API --> Auth[JWT and project authorization]
 Auth --> Service[Domain operations]
 Service --> ORM[SQLAlchemy]
 ORM --> DB[(SQLite WAL)]
 Worker[Separate Python worker] <-->|claim and publish| DB
 Browser -->|poll active jobs via proxy| Proxy
```

The frontend in frontend/src uses main.tsx for route selection and authenticated shell state. data.ts owns requests and query caching. Forms use native validation, with React Hook Form and Zod on authentication. pages, board and dashboard consume authorized data. The dashboard response includes all visible work for fast local search. Board moves optimistically change cached tasks, restore the previous snapshot on error and fetch authoritative order after settlement.

In backend/app, main.py limits writes and normalizes errors. auth.py resolves the session, schemas.py validates payloads, api.py and reports.py expose resources. service.py follows parent keys before granting access and records activity in the write transaction. SQLAlchemy sessions in db.py and models.py serve as the persistence layer. A request commits before response delivery or rolls back on exception.

In Compose, Nginx waits for the API health probe on startup and refreshes the Docker service address via the embedded resolver. A request during restart can still fail until the API returns.

Run one API process and one worker on one host. Only the migration service upgrades the shared volume at startup. worker.py runs independently from the HTTP lifecycle. It builds reports from a consistent read snapshot and commits the result, final status and notification together. See [job recovery](ASYNC_WORKFLOW.md).
