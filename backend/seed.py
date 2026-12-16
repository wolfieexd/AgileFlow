import os
from datetime import timedelta

from app.auth import hasher
from app.db import Session, now
from app.models import Member, Note, Project, Story, Task, User
from app.schemas import ProjectData, StoryData, TaskData
from app.service import save

data = [
    (
        "CP",
        "Customer Portal Modernization",
        "A faster self-service experience for customers.",
        [
            (
                "Passwordless sign-in",
                "Design sign-in flow",
                "Connect email provider",
                "Test expired links",
            ),
            (
                "Account preferences",
                "Build profile settings",
                "Validate phone numbers",
                "Save email preferences",
            ),
            (
                "Invoice history",
                "Add invoice filters",
                "Create PDF download",
                "Review empty states",
            ),
        ],
    ),
    (
        "AD",
        "Internal Analytics Dashboard",
        "Shared reporting and product insights.",
        [
            (
                "Weekly engagement",
                "Define active users",
                "Build retention chart",
                "Verify cohort totals",
            ),
            (
                "Revenue overview",
                "Import billing events",
                "Add date range picker",
                "Reconcile monthly totals",
            ),
            (
                "Saved views",
                "Design view selector",
                "Store dashboard filters",
                "Test shared views",
            ),
        ],
    ),
    (
        "MA",
        "Mobile Application Development",
        "Native tools for teams on the move.",
        [
            (
                "Push notifications",
                "Map permission states",
                "Register device tokens",
                "Test silent mode",
            ),
            (
                "Offline access",
                "Cache recent projects",
                "Queue offline edits",
                "Resolve sync conflicts",
            ),
            (
                "Accessible navigation",
                "Build bottom tabs",
                "Label touch controls",
                "Run screen reader tests",
            ),
        ],
    ),
]


def seed():
    if os.getenv("ENVIRONMENT", "development") != "development":
        raise RuntimeError("Development only")
    with Session.begin() as db:
        if db.query(User).first():
            return
        people = []
        for i, name in enumerate(
            ["Alex Morgan", "Priya Shah", "James Wilson", "Maya Chen", "Noah Patel"]
        ):
            u = User(
                name=name,
                email=name.split()[0].lower() + "@example.com",
                role="Admin" if not i else "Member",
                password_hash=hasher.hash("DemoFlow!27"),
            )
            db.add(u)
            people.append(u)
        db.flush()
        admin = people[0]
        today = now().date()
        for i, (key, name, desc, stories) in enumerate(data):
            p = Project(owner_id=admin.id)
            save(
                db,
                admin,
                p,
                p,
                ProjectData(
                    key=key,
                    name=name,
                    description=desc,
                    start=today - timedelta(days=21),
                    target=today + timedelta(days=14 + i * 9),
                ),
            )
            for u in people[1:]:
                db.add(Member(project_id=p.id, user_id=u.id))
            db.flush()
            for k, (title, *titles) in enumerate(stories):
                s = Story(project_id=p.id)
                save(
                    db,
                    admin,
                    p,
                    s,
                    StoryData(
                        title=title,
                        points=[5, 8, 3][k],
                        status="In Progress",
                        assignee_id=people[k].id,
                        criteria="Pass the team review and automated checks.",
                    ),
                )
                for m, label in enumerate(titles):
                    n = i * 9 + k * 3 + m
                    t = Task(story_id=s.id)
                    status = [
                        "Done",
                        "In Progress",
                        "In Review",
                        "Done",
                        "To Do",
                        "In Progress",
                        "To Do",
                        "Done",
                        "Done",
                        "To Do",
                        "In Review",
                    ][n % 11]
                    save(
                        db,
                        admin,
                        p,
                        t,
                        TaskData(
                            title=label,
                            due=today + timedelta(days=n % 12 - 2),
                            status=status,
                            priority=["High", "Medium", "Low", "Critical", "Medium"][
                                n % 5
                            ],
                            estimated=4,
                            actual=4 if status == "Done" else 0,
                            assignee_id=people[n % 5].id,
                        ),
                    )
                    if t.finished:
                        t.finished -= timedelta(days=n % 7)
        db.query(Note).delete()


if __name__ == "__main__":
    seed()
