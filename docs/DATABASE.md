# SQLite schema

```mermaid
erDiagram
 users ||--o{ projects : owns
 users ||--o{ project_members : joins
 projects ||--|{ project_members : includes
 projects ||--o{ user_stories : contains
 user_stories ||--o{ tasks : contains
 users o|--o{ tasks : assigned
 users o|--o{ user_stories : assigned
 projects ||--o{ activity_logs : records
 users ||--o{ activity_logs : acts
 projects ||--o{ background_jobs : queues
 users ||--o{ background_jobs : requests
 background_jobs ||--o| reports : produces
 projects ||--o{ notifications : scopes
 users ||--o{ notifications : receives
```

Every table has an integer primary key id and UTC created and updated timestamps. ORM defaults populate them. Dates use YYYY-MM-DD. The [migration](../backend/migrations/versions/4181ed6d485a_baseline.py) defines all columns, nullability and indexes.

|Table|Fields and constraints|
|---|---|
|users|Unique normalized email, name, password_hash, role, version for logout revocation|
|projects|Unique key, name, description, status, owner_id → users, nullable start and target|
|project_members|Unique pair of project_id and user_id. Creation also adds the owner|
|user_stories|project_id, title, description, criteria, nonnegative points, status, priority, optional assignee_id|
|tasks|story_id, title, description, status, priority, optional assignee_id and due, nonnegative estimated and actual hours, position, nullable finished|
|activity_logs|project_id, actor_id, action and resource label|
|background_jobs|type, project_id, requested_by, status, attempts, maximum, nullable retry_at, started, completed, lease, error|
|reports|Unique job_id is the result reference. content holds CSV text|
|notifications|project_id, user_id, message, read flag|

Foreign keys are indexed. Job selection uses status, retry_at and lease. Story and task status and task due are indexed. Human keys use US- or T- followed by 100 plus the autoincrement ID, so concurrent creation does not depend on row counts. Status choices and cross-table membership are enforced by application code. Task positions are ordered by position then ID and normalized on drag.

Project deletion cascades through membership, work, activity, jobs, reports and notifications. Story deletion cascades to tasks. User references restrict deletion for owners, actors and requesters. Assignees become null on user deletion. Removing membership clears assignments and notifications for that project. There is no user deletion API.

Foreign keys are enabled per connection. WAL lets readers coexist with one writer. BEGIN IMMEDIATE reserves writes with a ten-second busy timeout. This fits short small-team transactions on local disk. Avoid network filesystems and migrate to PostgreSQL if concurrent writes queue frequently. Back up using SQLite's online backup API. Run Alembic from backend with the same DB_PATH as the services.
