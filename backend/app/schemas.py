from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator

Name = Annotated[str, Field(min_length=1, max_length=120)]
Text = Annotated[str, Field(max_length=4000)]
Hours = Annotated[float, Field(ge=0, le=100000, allow_inf_nan=False)]
Status = Literal["To Do", "In Progress", "In Review", "Done"]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Email(Input):
    email: EmailStr


class Login(Email):
    password: Annotated[str, Field(min_length=8, max_length=128)]


class Register(Login):
    name: Name


class Profile(Input):
    name: Name


class ProjectData(Profile):
    key: Annotated[str, Field(pattern="^[A-Z][A-Z0-9]{1,9}$")]
    description: Text = ""
    status: Literal["Planned", "Active", "On Hold", "Completed", "Archived"] = "Active"
    start: date | None = None
    target: date | None = None

    @model_validator(mode="after")
    def dates(self):
        if self.start and self.target and self.start > self.target:
            raise ValueError("Target precedes start")
        return self


class WorkData(Input):
    title: Name
    description: Text = ""
    priority: Literal["Low", "Medium", "High", "Critical"] = "Medium"
    assignee_id: int | None = Field(default=None, gt=0, le=2**63 - 1)


class StoryData(WorkData):
    criteria: Text = ""
    points: int = Field(default=0, ge=0, le=1000)
    status: Literal["Backlog", "To Do", "In Progress", "In Review", "Done"] = "Backlog"


class TaskData(WorkData):
    due: date | None = None
    estimated: Hours = 0
    actual: Hours = 0
    status: Status = "To Do"


class Move(Input):
    status: Status
    before: int | None = Field(default=None, gt=0, le=2**63 - 1)
