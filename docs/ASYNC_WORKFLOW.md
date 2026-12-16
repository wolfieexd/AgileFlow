# Report queue

```mermaid
sequenceDiagram
 participant U as Browser
 participant A as API
 participant D as SQLite
 participant W as Worker
 U->>A: POST project report
 A->>D: Verify membership and insert QUEUED
 A-->>U: 202 with job ID
 W->>D: BEGIN IMMEDIATE, claim and commit
 W->>D: Read a project snapshot
 loop While active
 U->>A: GET jobs every 1.5 seconds
 end
 W->>D: Check lease, store CSV, notify and finish atomically
 U->>A: GET job download
 A->>D: Check current project membership
 A-->>U: CSV attachment
```

```mermaid
stateDiagram-v2
 [*] --> QUEUED
 QUEUED --> RUNNING
 RUNNING --> COMPLETED
 RUNNING --> RETRYING: transient error
 RETRYING --> RUNNING: retry time reached
 RUNNING --> RUNNING: expired lease and budget left
 RUNNING --> FAILED: revoked membership or exhausted budget
 FAILED --> QUEUED: manual retry creates new ID
```

The response only confirms persistence. Aggregation and escaping happen in a separate process, so slow exports stay outside request timeouts. No broker is required for a single local database. The worker checks once a second while idle. A short write transaction selects the oldest eligible row, increments attempts and sets a 60-second lease. A crash leaves a reclaimable row. The previous worker cannot publish after a new claim because the lease must match. A third abandoned claim fails when its lease expires. The unique reports.job_id constraint prevents duplicate results. Computation can repeat. Each separate POST intentionally creates another job.

Generation exceptions log only job ID and exception class. A transient failure persists RETRYING with delays of 5 and 10 seconds before the second and third attempts. Lost membership fails immediately and suppresses private notifications. Database failures outside generation return to the loop after three seconds and rely on lease recovery if already claimed. A manual retry keeps the failed history and starts a fresh three-attempt budget. Use the tests in [TESTING](TESTING.md) to reproduce without a fault endpoint.

Reports describe execution time. Project edits after the snapshot do not revise old CSVs. There is no lease heartbeat, retention policy or worker health alarm. Long-running exports would need renewable leases and streaming storage.
