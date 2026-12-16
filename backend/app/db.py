import os
from datetime import datetime, timezone

from fastapi import Request
from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker


def now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class Base(DeclarativeBase):
    pass


engine = create_engine(
    "sqlite:///" + os.getenv("DB_PATH", "agile.db"),
    connect_args={"check_same_thread": False, "timeout": 10},
    hide_parameters=True,
)


@event.listens_for(engine, "connect")
def configure(conn, _):
    conn.execute("PRAGMA foreign_keys=ON")
    conn.execute("PRAGMA journal_mode=WAL")


Session = sessionmaker(engine, expire_on_commit=False)


def database(request: Request):
    with Session() as db:
        db.execute(text("BEGIN" if request.method == "GET" else "BEGIN IMMEDIATE"))
        yield db
        db.commit()
