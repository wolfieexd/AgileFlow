import os, tempfile
from pathlib import Path

folder = tempfile.TemporaryDirectory()
os.environ["DB_PATH"] = str(Path(folder.name) / "tests.db")
import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.db import Base, engine, Session, now
from app.models import Job, Report
from app import worker


def client():
    return TestClient(
        app, headers={"X-AgileFlow": "1"}, base_url="http://testserver/api/v1/"
    )


def register(c, name):
    r = c.post(
        "auth/register",
        json=dict(name=name, email=name + "@example.com", password="testing123"),
    )
    assert r.status_code == 201, r.text
    return r.json()["id"]


@pytest.fixture
def team():
    assert (
        Path(engine.url.database).resolve()
        == Path(os.environ["DB_PATH"]).resolve()
        == Path(folder.name, "tests.db").resolve()
    )
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    a, b = client(), client()
    assert a.get("dashboard").status_code == 401
    register(a, "admin")
    register(b, "dev")
    r = a.post("projects", json=dict(name="=Alpha", key="AA"))
    assert r.status_code == 201, r.text
    assert a.post("projects", json=dict(name="Alpha", key="AA")).status_code == 409
    assert a.post("projects/1/stories", json=dict(title="Access")).status_code == 201
    return a, b


def test_auth(team):
    a, b = team
    assert a.post("auth/logout").status_code == 204
    assert a.get("auth/me").status_code == 401
    data = dict(email="admin@example.com", password="badpassword")
    assert a.post("auth/login", json=data).status_code == 401
    data["password"] = "testing123"
    assert a.post("auth/login", json=data).status_code == 200
    assert TestClient(app).post("/api/v1/auth/login", json=data).status_code == 403


def test_work(team):
    a, b = team
    assert a.put("projects/1", json=dict(key="AB", name="Beta")).status_code == 200
    task = dict(title="Test", assignee_id=2)
    assert a.post("stories/33/tasks", json=task).status_code == 404
    assert a.post("stories/1/tasks", json=task).status_code == 422
    assert b.get("stories/1").status_code == 403
    assert b.post("stories/1/tasks", json=task).status_code == 403
    assert (
        a.post("projects/1/members", json=dict(email="dev@example.com")).status_code
        == 201
    )
    assert b.delete("projects/1").status_code == 403
    assert b.post("stories/1/tasks", json=dict(**task, status="bad")).status_code == 422
    assert b.post("stories/1/tasks", json=task).status_code == 201
    assert b.post("stories/1/tasks", json=dict(title="Two")).status_code == 201
    assert b.patch("tasks/1/move", json=dict(status="Done")).status_code == 200
    d = a.get("dashboard").json()
    assert d["completed"] == 1 and d["projects"][0]["progress"] == 50
    assert a.delete("projects/1/members/2").status_code == 204
    assert b.get("tasks/1").status_code == 403
    assert a.get("tasks/1").json()["assignee_id"] is None
    assert a.delete("stories/1").status_code == 204
    assert a.get("tasks/1").status_code == 404


def queue(a):
    r = a.post("projects/1/reports")
    assert (
        r.status_code == 202 and r.json()["id"] == 1 and r.json()["status"] == "QUEUED"
    )


def test_report(team):
    a, b = team
    queue(a)
    assert worker.tick() and not worker.tick()
    assert a.get("jobs/1").json()["status"] == "COMPLETED"
    assert "'=Alpha" in a.get("jobs/1/download").text
    assert b.get("jobs/1/download").status_code == 403
    assert b.get("jobs/1").status_code == 403
    with Session() as db:
        assert db.query(Report).count() == 1


def test_failure(team, monkeypatch):
    a, b = team
    queue(a)
    monkeypatch.setattr(worker, "generate", lambda *_: 1 / 0)
    for i in range(3):
        assert worker.tick()
        with Session.begin() as db:
            job = db.get(Job, 1)
            assert job.attempts == i + 1
            if i < 2:
                assert (
                    job.status == "RETRYING"
                    and 4 * 2**i < (job.retry_at - now()).total_seconds() <= 5 * 2**i
                )
                assert not worker.tick()
                job.retry_at = now()
            else:
                assert job.status == "FAILED"
    assert a.post("jobs/1/retry").json()["id"] == 2


def test_recover(team):
    a, b = team
    queue(a)
    assert worker.claim() and not worker.claim()
    with Session.begin() as db:
        db.get(Job, 1).lease = now()
    assert worker.tick()
    assert a.get("jobs/1").json()["attempts"] == 2


def teardown_module():
    engine.dispose()
    folder.cleanup()


def test_revoked_requester(team):
    a, b = team
    assert (
        a.post("projects/1/members", json={"email": "dev@example.com"}).status_code
        == 201
    )
    queue(b)
    assert a.delete("projects/1/members/2").status_code == 204
    assert worker.tick()
    result = a.get("jobs/1").json()
    assert result["status"] == "FAILED" and result["attempts"] == 1
    assert b.post("jobs/1/retry").status_code == 403
    assert a.post("jobs/1/retry").status_code == 202
    assert worker.tick()
    assert a.get("jobs/2/download").status_code == 200


def test_board_order_and_scope(team):
    a, b = team
    for title in ("A", "B", "C"):
        assert a.post("stories/1/tasks", json={"title": title}).status_code == 201
    assert (
        a.patch("tasks/3/move", json={"before": 1, "status": "To Do"}).status_code
        == 200
    )
    assert [t["id"] for t in a.get("projects/1").json()["tasks"]] == [3, 1, 2]
    assert (
        a.patch("tasks/1/move", json={"before": 2, "status": "Done"}).status_code == 409
    )
    assert a.get("tasks/1").json()["status"] == "To Do"
    assert b.patch("tasks/1/move", json={"status": "Done"}).status_code == 403
    assert a.get("dashboard").json()["completed"] == 0


def test_two_project_boundary(team):
    a, b = team
    a.post("projects/1/members", json={"email": "dev@example.com"}).raise_for_status()
    a.post("projects", json={"name": "Private", "key": "PV"}).raise_for_status()
    a.post("projects/2/stories", json={"title": "Private story"}).raise_for_status()
    a.post(
        "stories/2/tasks", json={"title": "Private task", "assignee_id": 1}
    ).raise_for_status()
    a.post("projects/2/reports").raise_for_status()
    assert worker.tick()
    assert b.get("projects/1").status_code == 200
    assert [p["id"] for p in b.get("dashboard").json()["projects"]] == [1]
    assert b.get("jobs").json() == []
    for path in ["projects/2", "stories/2", "tasks/1", "jobs/1", "jobs/1/download"]:
        assert b.get(path).status_code == 403
    for method, path, body in [
        ("post", "projects/2/stories", {"title": "Other"}),
        ("put", "stories/2", {"title": "Other"}),
        ("put", "tasks/1", {"title": "Other"}),
        ("patch", "tasks/1/move", {"status": "Done"}),
        ("post", "projects/2/reports", None),
        ("post", "jobs/1/retry", None),
        ("patch", "notifications/1/read", None),
        ("delete", "tasks/1", None),
        ("post", "projects/1/members", {"email": "dev@example.com"}),
    ]:
        assert b.request(method, path, json=body).status_code == 403, path
    assert a.get("tasks/1").json()["title"] == "Private task"


def test_validation_and_cascade(team):
    a, _ = team
    assert a.get("dashboard").json()["projects"][0]["progress"] == 0
    assert a.get("projects/" + str(2**64)).status_code == 422
    assert a.post("projects/999/stories", json={"title": "x"}).status_code == 404
    a.post("stories/1/tasks", json={"title": "First"}).raise_for_status()
    for invalid in (
        {"assignee_id": 999},
        {"assignee_id": 2},
        {"status": "bad"},
        {"actual": -1},
        {"story_id": 999},
    ):
        assert a.put("tasks/1", json={"title": "Changed", **invalid}).status_code == 422
    assert a.get("tasks/1").json()["title"] == "First"
    queue(a)
    assert worker.tick()
    assert a.delete("projects/1").status_code == 204
    for path in ("tasks/1", "stories/1", "jobs/1/download"):
        assert a.get(path).status_code == 404
    with engine.connect() as conn:
        assert conn.exec_driver_sql("PRAGMA foreign_keys").scalar() == 1
        assert not conn.exec_driver_sql("PRAGMA foreign_key_check").all()
        assert not conn.exec_driver_sql("SELECT id FROM reports").all()


def test_auth_invariants(team):
    import jwt
    from app.auth import secret
    from app.models import User

    a, _ = team
    with Session() as db:
        assert db.get(User, 1).password_hash.startswith("$argon2id$")
    cookie = a.cookies.get("session")
    claims = jwt.decode(cookie, secret, algorithms=["HS256"])
    import time

    assert 7100 < claims["exp"] - time.time() <= 7200
    a.post("auth/logout").raise_for_status()
    for value in (
        cookie,
        jwt.encode({**claims, "v": 1, "exp": 1}, secret, algorithm="HS256"),
        jwt.encode({"sub": "1", "v": 1}, secret, algorithm="HS256"),
    ):
        a.cookies.set("session", value)
        assert a.get("dashboard").status_code == 401
    preflight = a.options(
        "projects",
        headers={
            "Origin": "https://example.org",
            "Access-Control-Request-Method": "POST",
        },
    )
    assert "access-control-allow-origin" not in preflight.headers


def test_competing_workers_and_csv(team):
    import csv, io
    from concurrent.futures import ThreadPoolExecutor

    a, _ = team
    for status in ("Done", "To Do"):
        a.post(
            "stories/1/tasks",
            json={
                "title": "@unsafe, quoted",
                "priority": "High",
                "status": status,
                "due": "2020-01-01",
                "assignee_id": 1,
            },
        ).raise_for_status()
    queue(a)
    with ThreadPoolExecutor(max_workers=3) as pool:
        assert sum(pool.map(lambda _: worker.tick(), range(3))) == 1
    rows = list(csv.reader(io.StringIO(a.get("jobs/1/download").text)))
    for expected in [
        ["Tasks", "2"],
        ["Completed", "1"],
        ["Overdue", "1"],
        ["Completion", "50.0%"],
        ["High", "2"],
        ["admin", "2", "1"],
    ]:
        assert expected in rows
    assert rows[-1][2] == "'@unsafe, quoted"
    assert a.get("jobs/1").json()["attempts"] == 1
    with Session() as db:
        assert db.query(Report).count() == 1


def test_process_restart(team):
    import subprocess, sys

    a, _ = team
    queue(a)

    def run(code):
        subprocess.run(
            [sys.executable, "-c", "from app import worker; " + code],
            check=True,
            timeout=30,
        )

    run("assert worker.claim()")
    assert a.get("jobs/1").json()["status"] == "RUNNING"
    with Session.begin() as db:
        db.get(Job, 1).lease = now()
    run("assert worker.tick()")
    assert a.get("jobs/1").json()["attempts"] == 2
    assert a.get("jobs/1/download").status_code == 200
