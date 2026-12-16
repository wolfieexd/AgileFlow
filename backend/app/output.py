from datetime import datetime

from pydantic import BaseModel

from .schemas import ProjectData, StoryData, TaskData


class Account(BaseModel):
    id: int
    name: str
    role: str
    email: str


class Record(BaseModel):
    id: int
    created: datetime
    updated: datetime


class Project(ProjectData, Record):
    owner_id: int


class Task(TaskData, Record):
    code: str
    story_id: int
    position: int
    finished: datetime | None


class Story(StoryData, Record):
    code: str
    project_id: int


class Activity(Record):
    project_id: int
    actor_id: int
    action: str
    resource: str


class Snapshot(Project):
    members: list[Account]
    stories: list[Story]
    tasks: list[Task]
    activity: list[Activity]
    progress: int


class Dashboard(BaseModel):
    projects: list[Snapshot]
    total: int
    completed: int
    overdue: int


class Notification(Record):
    project_id: int
    user_id: int
    message: str
    read: bool


class Job(Record):
    project_id: int
    requested_by: int
    type: str
    status: str
    attempts: int
    maximum: int
    started: datetime | None
    completed: datetime | None
    lease: datetime | None
    retry_at: datetime | None
    error: str | None
