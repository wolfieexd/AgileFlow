import csv
import io
import logging
import time
from collections import Counter
from datetime import timedelta

from sqlalchemy import and_, or_, text

from .db import Session, now
from .models import Job, Note, Project, Report, Story
from .service import log, member, tasks, team


def safe(value):
    s = str(value)
    return (
        "'" + s
        if s.lstrip().startswith(("=", "+", "-", "@", "＝", "＋", "－", "＠"))
        or s.startswith(("\t", "\r", "\n"))
        else s
    )


def generate(db, j):
    p = db.get(Project, j.project_id)
    if not member(db, p.id, j.requested_by):
        raise PermissionError()
    items = tasks(db, p.id).all()
    stamp = now()
    done = sum(t.status == "Done" for t in items)
    out = io.StringIO(newline="")
    writer = csv.writer(out, quoting=csv.QUOTE_ALL)
    writer.writerows(
        [
            ["Project", safe(p.name)],
            ["Description", safe(p.description)],
            ["Status", p.status],
            ["Generated UTC", stamp],
            ["Stories", db.query(Story).filter_by(project_id=p.id).count()],
            ["Tasks", len(items)],
            ["Completed", done],
            ["Pending", len(items) - done],
            [
                "Overdue",
                sum(
                    bool(t.due and t.due < stamp.date() and t.status != "Done")
                    for t in items
                ),
            ],
            ["Completion", f"{100 * done / len(items) if items else 0:.1f}%"],
        ]
    )
    for field in ("status", "priority"):
        writer.writerow([field.title(), "Tasks"])
        writer.writerows(Counter(getattr(t, field) for t in items).items())
    writer.writerow(["Member", "Assigned", "Open"])
    for u in team(db, p.id):
        assigned = [t for t in items if t.assignee_id == u.id]
        writer.writerow(
            [safe(u.name), len(assigned), sum(t.status != "Done" for t in assigned)]
        )
    writer.writerow(["Story", "Task", "Title", "Status", "Priority"])
    writer.writerows(
        [db.get(Story, t.story_id).code, t.code, safe(t.title), t.status, t.priority]
        for t in items
    )
    return out.getvalue()


def finish(db, j, status):
    j.status = status
    j.completed = now()
    j.lease = None
    j.retry_at = None
    if member(db, j.project_id, j.requested_by):
        db.add(
            Note(
                project_id=j.project_id,
                user_id=j.requested_by,
                message=f"{db.get(Project, j.project_id).key} report #{j.id} · {status.lower()}",
            )
        )
    log(db, j.project_id, j.requested_by, "Report " + status.lower(), f"#{j.id}")


def claim():
    with Session.begin() as db:
        db.execute(text("BEGIN IMMEDIATE"))
        j = (
            db.query(Job)
            .filter(
                or_(
                    Job.status == "QUEUED",
                    and_(Job.status == "RETRYING", Job.retry_at <= now()),
                    and_(Job.status == "RUNNING", Job.lease <= now()),
                )
            )
            .order_by(Job.id)
            .first()
        )
        if not j:
            return
        if j.attempts >= j.maximum:
            j.error = "Worker lease expired"
            finish(db, j, "FAILED")
            return
        j.attempts += 1
        j.started = now()
        j.lease = j.started + timedelta(seconds=60)
        j.status = "RUNNING"
        j.retry_at = j.error = None
        return j.id, j.lease


def tick():
    token = claim()
    if not token:
        return False
    id, lease = token
    failure = None
    try:
        with Session() as db:
            db.execute(text("BEGIN"))
            content = generate(db, db.get(Job, id))
    except Exception as exc:
        failure = (
            "Membership revoked"
            if isinstance(exc, PermissionError)
            else "Generation error"
        )
        logging.error("Job %d failed (%s)", id, type(exc).__name__)
    with Session.begin() as db:
        db.execute(text("BEGIN IMMEDIATE"))
        j = db.get(Job, id)
        if not j or j.status != "RUNNING" or j.lease != lease:
            return True
        if not member(db, j.project_id, j.requested_by):
            failure = "Membership revoked"
        if failure:
            j.error = failure
            j.lease = None
            if failure == "Membership revoked" or j.attempts >= j.maximum:
                finish(db, j, "FAILED")
            else:
                j.status = "RETRYING"
                j.retry_at = now() + timedelta(seconds=5 * 2 ** (j.attempts - 1))
        else:
            db.add(Report(job_id=id, content=content))
            finish(db, j, "COMPLETED")
    return True


if __name__ == "__main__":
    while True:
        try:
            if not tick():
                time.sleep(1)
        except Exception as exc:
            logging.error("Worker loop: %s", type(exc).__name__)
            time.sleep(3)
