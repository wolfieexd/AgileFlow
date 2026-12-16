# API guide

Interactive [Swagger](http://127.0.0.1:8000/docs) and [ReDoc](http://127.0.0.1:8000/redoc) describe request schemas. In Swagger select Authorize and enter 1 for X-AgileFlow, then execute login. All writes require this custom header. Keep the returned HttpOnly cookie. Prefix paths below with /api/v1 except /health.

|Method and path|Contract|
|---|---|
|GET /health|Public process liveness|
|POST /auth/register|name, email, password (8–128), returns 201 and session|
|POST /auth/login, /auth/logout|Email and password to sign in, empty logout returns 204|
|GET /auth/session|Session probe returning account or null for anonymous browsers|
|GET or PATCH /auth/me|Account summary or change name|
|GET /dashboard|Visible project snapshots plus total, completed, overdue task counts|
|GET /projects|Name search q, exact status, offset default 0, limit 1–100 default 25, descending boolean for name order|
|POST /projects|Admin creates project with unique uppercase key and name|
|GET, PUT, DELETE /projects/{id}|Snapshot includes members, stories, tasks, progress and last 30 activities. Admin replaces or deletes|
|POST /projects/{id}/members|Admin adds registered account by email|
|DELETE /projects/{id}/members/{uid}|Admin removes non-owner|
|POST /projects/{id}/stories|Create with title and optional work fields|
|POST /stories/{id}/tasks|Create with title and optional work fields|
|GET, PUT, DELETE /stories/{id} or /tasks/{id}|Read or replace a work item. Deletion requires Admin|
|PATCH /tasks/{id}/move|status and optional before task ID within destination column. Omit to append|
|POST /projects/{id}/reports|Queue CSV, 202|
|GET /jobs or /jobs/{id}|Visible jobs newest first or single job|
|POST /jobs/{id}/retry|Failed job only, 202 for new job|
|GET /jobs/{id}/download|Completed CSV|
|GET /notifications|Latest 100, unread first|
|PATCH /notifications/{id}/read or POST /notifications/read-all|Mark own notifications read, 204|

Members can read and edit work and generate reports within their projects. Admin also needs membership. Lists other than projects are small-team snapshots. My Tasks, team, backlog and board filtering run locally. PUT replaces editable fields with defaults for omitted optional values. Parent links are immutable. Records are flat JSON using the [schema names](DATABASE.md). Work includes code. No password hashes are returned.

Example from a POSIX terminal on a demo instance (use a private temporary cookie jar and discard it afterwards).

```sh
api=http://127.0.0.1:8000/api/v1
jar=$(mktemp)
curl -c "$jar" -H 'X-AgileFlow: 1' -H 'Content-Type: application/json' -d '{"email":"alex@example.com","password":"DemoFlow!27"}' "$api/auth/login"
curl -b "$jar" -H 'X-AgileFlow: 1' -H 'Content-Type: application/json' -d '{"name":"Billing","key":"BIL"}' "$api/projects"
curl -b "$jar" -H 'X-AgileFlow: 1' -X POST "$api/projects/1/reports"
curl -b "$jar" "$api/jobs"
rm "$jar"
```

Example 202 response excerpt

```json
{"id":1,"project_id":1,"status":"QUEUED","attempts":0,"maximum":3}
```

Creation returns 201, ordinary reads and updates 200, deletion 204. Errors include a detail string such as {"detail":"Project permission required"}. Expect 401 for missing or invalid sessions, 403 for forbidden access or missing header, 404 for missing objects, 409 for uniqueness or state conflicts, 413 for large bodies, 422 for invalid inputs and 429 for repeated login failures. Unexpected faults can return a generic 500.

