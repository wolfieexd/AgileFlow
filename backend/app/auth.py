import os
import secrets
import time
from collections import defaultdict
from datetime import timedelta

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy.orm import Session

from . import output
from .db import database, now
from .models import User
from .schemas import Login, Profile, Register

router = APIRouter(prefix="/auth")
DB = Depends(database, scope="function")
secret = os.getenv("JWT_SECRET") or secrets.token_hex(32)
if len(secret) < 32:
    raise RuntimeError("Use at least 32 characters for JWT_SECRET")
hasher = PasswordHasher()
attempts = defaultdict(list)


def public(user: User):
    return dict(id=user.id, email=user.email, role=user.role, name=user.name)


def current(request: Request, db: Session = DB) -> User:
    try:
        data = jwt.decode(
            request.cookies.get("session", ""),
            secret,
            algorithms=["HS256"],
            options={"require": ["exp", "sub", "v"]},
        )
        user = db.get(User, int(data["sub"]))
        if user and user.version == data["v"]:
            return user
    except (jwt.InvalidTokenError, ValueError, TypeError, OverflowError):
        pass
    raise HTTPException(401, "Sign in to continue")


Me = Depends(current)


def sign(user: User, response: Response):
    token = jwt.encode(
        dict(sub=str(user.id), v=user.version, exp=now() + timedelta(hours=2)),
        secret,
        algorithm="HS256",
    )
    response.set_cookie(
        "session",
        token,
        max_age=7200,
        httponly=True,
        samesite="strict",
        secure=os.getenv("HTTPS") == "1",
    )
    return public(user)


@router.post("/register", status_code=201, response_model=output.Account)
def register(body: Register, response: Response, db: Session = DB):
    user = User(
        name=body.name,
        email=body.email.lower(),
        password_hash=hasher.hash(body.password),
        role="Member" if db.query(User).first() else "Admin",
    )
    db.add(user)
    db.flush()
    return sign(user, response)


@router.post("/login", response_model=output.Account)
def login(body: Login, request: Request, response: Response, db: Session = DB):
    ip = request.client.host
    t = time.monotonic()
    attempts[ip] = [v for v in attempts[ip] if v > t - 60]
    if len(attempts[ip]) >= 20:
        raise HTTPException(429, "Try again in one minute")
    user = db.query(User).filter_by(email=body.email.lower()).first()
    try:
        if user and hasher.verify(user.password_hash, body.password):
            return sign(user, response)
    except VerificationError:
        pass
    attempts[ip].append(t)
    raise HTTPException(401, "Incorrect email or password")


@router.get("/me", response_model=output.Account)
def me(user: User = Me):
    return public(user)


@router.patch("/me", response_model=output.Account)
def profile(body: Profile, user: User = Me):
    user.name = body.name
    return public(user)


@router.post("/logout", status_code=204)
def logout(response: Response, user: User = Me):
    user.version += 1
    response.delete_cookie("session")


@router.get("/session", response_model=output.Account | None)
def session(request: Request, db: Session = DB):
    try:
        return public(current(request, db))
    except HTTPException:
        return None
