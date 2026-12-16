from fastapi import HTTPException
from sqlalchemy.orm import Session

from .auth import public
from .db import now
from .models import Activity, Member, Note, Project, Story, Task, User


def get(db: Session, model, id: int):
    obj = db.get(model, id)
    if not obj:
        raise HTTPException(404, "Resource not found")
    return obj


def member(db: Session, pid: int, uid: int):
    return db.query(Member).filter_by(project_id=pid, user_id=uid).first()


def access(db: Session, user: User, obj, admin=False) -> Project:
    if isinstance(obj, Task):
        obj = get(db, Story, obj.story_id)
    project = obj if isinstance(obj, Project) else get(db, Project, obj.project_id)
    if not member(db, project.id, user.id) or (admin and user.role != "Admin"):
        raise HTTPException(403, "Project permission required")
    return project


def log(db, pid, uid, action, resource):
    db.add(Activity(project_id=pid, actor_id=uid, action=action, resource=resource))


def row(obj):
    data = {c.name: getattr(obj, c.name) for c in obj.__table__.columns}
    if isinstance(obj, (Task, Story)):
        data["code"] = obj.code
    return data


def save(db, user, project, item, body):
    new = item.id is None
    old = item.status
    previous = getattr(item, "assignee_id", None)
    # Check before mutation so ORM autoflush cannot turn a validation error into a conflict.
    uid = getattr(body, "assignee_id", None)
    if uid is not None and not member(db, project.id, uid):
        raise HTTPException(422, "Assign a project member")
    for field, value in body.model_dump().items():
        setattr(item, field, value)
    if isinstance(item, Task) and old != item.status:
        item.finished = now() if item.status == "Done" else None
    db.add(item)
    db.flush()
    if isinstance(item, Project) and new:
        db.add(Member(project_id=item.id, user_id=user.id))
    label = item.name if isinstance(item, Project) else item.code + " " + item.title
    action = "Created" if new else "Updated"
    if not new and old != item.status:
        action = "Moved to " + item.status
    log(db, project.id, user.id, action, label)
    if uid and previous != uid:
        log(db, project.id, user.id, "Assigned to " + db.get(User, uid).name, label)
        db.add(
            Note(
                project_id=project.id, user_id=uid, message="Assigned to you · " + label
            )
        )
    return row(item)


def tasks(db, pid):
    return (
        db.query(Task)
        .join(Story)
        .filter(Story.project_id == pid)
        .order_by(Task.position, Task.id)
    )


def team(db, pid):
    return db.query(User).join(Member).filter(Member.project_id == pid).all()


def snapshot(db, p):
    items = tasks(db, p.id).all()
    done = sum(t.status == "Done" for t in items)
    return dict(
        **row(p),
        members=list(map(public, team(db, p.id))),
        stories=list(map(row, db.query(Story).filter_by(project_id=p.id))),
        tasks=list(map(row, items)),
        progress=round(100 * done / len(items)) if items else 0,
        activity=list(
            map(
                row,
                db.query(Activity)
                .filter_by(project_id=p.id)
                .order_by(Activity.id.desc())
                .limit(30),
            )
        ),
    )
