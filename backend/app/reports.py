from fastapi import APIRouter, HTTPException, Response
from sqlalchemy.orm import Session

from . import output
from .auth import DB, Me
from .models import Job, Member, Project, Report, User
from .service import access, get, row

router = APIRouter()


def enqueue(db, pid, uid):
    j = Job(project_id=pid, requested_by=uid)
    db.add(j)
    db.flush()
    return row(j)


@router.post("/projects/{id}/reports", status_code=202, response_model=output.Job)
def request_report(id: int, user: User = Me, db: Session = DB):
    access(db, user, get(db, Project, id))
    return enqueue(db, id, user.id)


@router.get("/jobs", response_model=list[output.Job])
def history(user: User = Me, db: Session = DB):
    return [
        row(j)
        for j in db.query(Job)
        .join(Member, Member.project_id == Job.project_id)
        .filter(Member.user_id == user.id)
        .order_by(Job.id.desc())
    ]


@router.get("/jobs/{id}", response_model=output.Job)
def job(id: int, user: User = Me, db: Session = DB):
    j = get(db, Job, id)
    access(db, user, j)
    return row(j)


@router.post("/jobs/{id}/retry", status_code=202, response_model=output.Job)
def retry(id: int, user: User = Me, db: Session = DB):
    j = get(db, Job, id)
    access(db, user, j)
    if j.status != "FAILED":
        raise HTTPException(409, "Only failed jobs can be retried")
    return enqueue(db, j.project_id, user.id)


@router.get("/jobs/{id}/download")
def download(id: int, user: User = Me, db: Session = DB):
    j = get(db, Job, id)
    access(db, user, j)
    r = db.query(Report).filter_by(job_id=id).first()
    if not r:
        raise HTTPException(409, "Report unavailable")
    return Response(
        r.content,
        media_type="text/csv",
        headers={
            "Content-Disposition": f"attachment; filename=progress-{id}.csv",
            "Cache-Control": "no-store",
        },
    )
