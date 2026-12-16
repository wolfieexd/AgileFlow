from fastapi import APIRouter, HTTPException, Query
from sqlalchemy.orm import Session

from . import output
from .auth import DB, Me, public
from .db import now
from .models import Member, Note, Project, Story, Task, User
from .schemas import Email, Move, ProjectData, StoryData, TaskData
from .service import access, get, log, member, row, save, snapshot, tasks

router = APIRouter()


@router.get("/dashboard", response_model=output.Dashboard)
def dashboard(user: User = Me, db: Session = DB):
    projects = [
        snapshot(db, p)
        for p in db.query(Project)
        .join(Member)
        .filter(Member.user_id == user.id)
        .order_by(Project.id.desc())
    ]
    items = [t for p in projects for t in p["tasks"]]
    return dict(
        projects=projects,
        total=len(items),
        completed=sum(t["status"] == "Done" for t in items),
        overdue=sum(
            bool(t["due"] and t["due"] < now().date() and t["status"] != "Done")
            for t in items
        ),
    )


@router.get("/projects", response_model=list[output.Project])
def projects(
    q: str = "",
    status: str = "",
    offset: int = Query(0, ge=0, le=2**63 - 1),
    limit: int = Query(25, ge=1, le=100),
    descending: bool = False,
    user: User = Me,
    db: Session = DB,
):
    query = (
        db.query(Project)
        .join(Member)
        .filter(Member.user_id == user.id, Project.name.contains(q, autoescape=True))
    )
    if status:
        query = query.filter(Project.status == status)
    return [
        row(p)
        for p in query.order_by(Project.name.desc() if descending else Project.name)
        .offset(offset)
        .limit(limit)
    ]


@router.post("/projects", status_code=201, response_model=output.Project)
def create_project(body: ProjectData, user: User = Me, db: Session = DB):
    if user.role != "Admin":
        raise HTTPException(403, "Admin required")
    p = Project(owner_id=user.id)
    return save(db, user, p, p, body)


@router.get("/projects/{id}", response_model=output.Snapshot)
def detail(id: int, user: User = Me, db: Session = DB):
    return snapshot(db, access(db, user, get(db, Project, id)))


@router.put("/projects/{id}", response_model=output.Project)
def update_project(id: int, body: ProjectData, user: User = Me, db: Session = DB):
    p = access(db, user, get(db, Project, id), True)
    return save(db, user, p, p, body)


@router.post("/projects/{id}/members", status_code=201, response_model=output.Account)
def add_member(id: int, body: Email, user: User = Me, db: Session = DB):
    access(db, user, get(db, Project, id), True)
    target = db.query(User).filter_by(email=body.email.lower()).first()
    if not target:
        raise HTTPException(404, "No account for that email")
    db.add(Member(project_id=id, user_id=target.id))
    log(db, id, user.id, "Added", target.name)
    return public(target)


@router.delete("/projects/{id}/members/{uid}", status_code=204)
def remove_member(id: int, uid: int, user: User = Me, db: Session = DB):
    p = access(db, user, get(db, Project, id), True)
    link = member(db, id, uid)
    if not link or uid == p.owner_id:
        raise HTTPException(409, "Cannot remove owner or missing member")
    for item in [*tasks(db, id), *db.query(Story).filter_by(project_id=id)]:
        if item.assignee_id == uid:
            item.assignee_id = None
    db.query(Note).filter_by(project_id=id, user_id=uid).delete()
    db.delete(link)
    log(db, id, user.id, "Removed", get(db, User, uid).name)


@router.post("/projects/{id}/stories", status_code=201, response_model=output.Story)
def create_story(id: int, body: StoryData, user: User = Me, db: Session = DB):
    return save(
        db, user, access(db, user, get(db, Project, id)), Story(project_id=id), body
    )


@router.put("/stories/{id}", response_model=output.Story)
def update_story(id: int, body: StoryData, user: User = Me, db: Session = DB):
    s = get(db, Story, id)
    return save(db, user, access(db, user, s), s, body)


@router.post("/stories/{id}/tasks", status_code=201, response_model=output.Task)
def create_task(id: int, body: TaskData, user: User = Me, db: Session = DB):
    return save(db, user, access(db, user, get(db, Story, id)), Task(story_id=id), body)


@router.put("/tasks/{id}", response_model=output.Task)
def update_task(id: int, body: TaskData, user: User = Me, db: Session = DB):
    t = get(db, Task, id)
    return save(db, user, access(db, user, t), t, body)


@router.patch("/tasks/{id}/move", response_model=output.Task)
def move(id: int, body: Move, user: User = Me, db: Session = DB):
    t = get(db, Task, id)
    p = access(db, user, t)
    column = [x for x in tasks(db, p.id) if x.status == body.status and x.id != id]
    ids = [x.id for x in column]
    if body.before is not None and body.before not in ids:
        raise HTTPException(409, "Destination changed")
    column.insert(ids.index(body.before) if body.before else len(ids), t)
    for i, x in enumerate(column):
        x.position = i
    if t.status != body.status:
        t.status = body.status
        t.finished = now() if t.status == "Done" else None
    log(db, p.id, user.id, "Moved to " + t.status, t.code + " " + t.title)
    return row(t)


def resource_routes(path, model):
    @router.get(
        path + "/{id}",
        name="Read " + path,
        response_model=output.Story if model is Story else output.Task,
    )
    def read(id: int, user: User = Me, db: Session = DB):
        obj = get(db, model, id)
        access(db, user, obj)
        return row(obj)

    @router.delete(path + "/{id}", status_code=204, name="Delete " + path)
    def delete(id: int, user: User = Me, db: Session = DB):
        obj = get(db, model, id)
        p = access(db, user, obj, True)
        log(db, p.id, user.id, "Deleted", obj.code + " " + obj.title)
        db.delete(obj)


resource_routes("/tasks", Task)
resource_routes("/stories", Story)


@router.delete("/projects/{id}", status_code=204)
def delete_project(id: int, user: User = Me, db: Session = DB):
    db.delete(access(db, user, get(db, Project, id), True))


@router.get("/notifications", response_model=list[output.Notification])
def notifications(user: User = Me, db: Session = DB):
    return [
        row(n)
        for n in db.query(Note)
        .filter_by(user_id=user.id)
        .order_by(Note.read, Note.id.desc())
        .limit(100)
    ]


@router.post("/notifications/read-all", status_code=204)
def all_read(user: User = Me, db: Session = DB):
    db.query(Note).filter_by(user_id=user.id).update({"read": True})


@router.patch("/notifications/{id}/read", status_code=204)
def read_note(id: int, user: User = Me, db: Session = DB):
    n = get(db, Note, id)
    if n.user_id != user.id:
        raise HTTPException(403, "Private notification")
    n.read = True
