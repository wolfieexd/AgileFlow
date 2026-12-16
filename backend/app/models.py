from datetime import date, datetime

from sqlalchemy import CheckConstraint, ForeignKey, Index, UniqueConstraint
from sqlalchemy.orm import Mapped as M
from sqlalchemy.orm import mapped_column as col

from .db import Base, now


def ref(table, delete="CASCADE", **kw):
    return col(ForeignKey(table + ".id", ondelete=delete), index=True, **kw)


class Record(Base):
    __abstract__ = True
    id: M[int] = col(primary_key=True)
    created: M[datetime] = col(default=now)
    updated: M[datetime] = col(default=now, onupdate=now)
    __table_args__ = {"sqlite_autoincrement": True}


class User(Record):
    __tablename__ = "users"
    email: M[str] = col(unique=True)
    name: M[str]
    password_hash: M[str]
    role: M[str] = col(default="Member")
    version: M[int] = col(default=0)


class Project(Record):
    __tablename__ = "projects"
    key: M[str] = col(unique=True)
    name: M[str]
    description: M[str]
    owner_id: M[int] = ref("users", "RESTRICT")
    status: M[str]
    start: M[date | None]
    target: M[date | None]


class Member(Record):
    __tablename__ = "project_members"
    project_id: M[int] = ref("projects")
    user_id: M[int] = ref("users")
    __table_args__ = (UniqueConstraint("project_id", "user_id"),)


class Work(Record):
    __abstract__ = True
    title: M[str]
    description: M[str]
    status: M[str] = col(index=True)
    priority: M[str]
    assignee_id: M[int | None] = ref("users", "SET NULL")

    @property
    def code(self):
        return ("US-" if isinstance(self, Story) else "T-") + str(self.id + 100)


class Story(Work):
    __tablename__ = "user_stories"
    project_id: M[int] = ref("projects")
    criteria: M[str]
    points: M[int] = col(CheckConstraint("points>=0"))


class Task(Work):
    __tablename__ = "tasks"
    story_id: M[int] = ref("user_stories")
    due: M[date | None] = col(index=True)
    estimated: M[float] = col(CheckConstraint("estimated>=0"))
    actual: M[float] = col(CheckConstraint("actual>=0"))
    position: M[int] = col(default=0)
    finished: M[datetime | None]


class Activity(Record):
    __tablename__ = "activity_logs"
    project_id: M[int] = ref("projects")
    actor_id: M[int] = ref("users", "RESTRICT")
    action: M[str]
    resource: M[str]


class Job(Record):
    __tablename__ = "background_jobs"
    project_id: M[int] = ref("projects")
    requested_by: M[int] = ref("users", "RESTRICT")
    type: M[str] = col(default="progress")
    status: M[str] = col(default="QUEUED")
    attempts: M[int] = col(default=0)
    maximum: M[int] = col(default=3)
    retry_at: M[datetime | None]
    started: M[datetime | None]
    completed: M[datetime | None]
    lease: M[datetime | None]
    error: M[str | None]
    __table_args__ = (
        Index("queue", "status", "retry_at", "lease"),
        {"sqlite_autoincrement": True},
    )


class Report(Record):
    __tablename__ = "reports"
    job_id: M[int] = ref("background_jobs", unique=True)
    content: M[str]


class Note(Record):
    __tablename__ = "notifications"
    user_id: M[int] = ref("users")
    project_id: M[int] = ref("projects")
    message: M[str]
    read: M[bool] = col(default=False)
