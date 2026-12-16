from fastapi import Depends, FastAPI, Request, HTTPException


from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.security import APIKeyHeader
from sqlalchemy.exc import IntegrityError

from . import api, auth, reports


def validate_ids(request: Request):
    for value in request.path_params.values():
        if (
            not value.isascii()
            or not value.isdecimal()
            or len(value) > 19
            or not 0 < int(value) < 2**63
        ):
            raise HTTPException(422, "Invalid resource ID")


app = FastAPI(
    title="AgileFlow",
    version="1.0",
    dependencies=[
        Depends(validate_ids),
        Depends(
            APIKeyHeader(
                name="X-AgileFlow",
                auto_error=False,
                description="Enter 1 to enable writes",
            )
        ),
    ],
)
for module in (auth, api, reports):
    app.include_router(module.router, prefix="/api/v1")


@app.middleware("http")
async def guard(request: Request, call_next):
    if request.method not in ("GET", "HEAD", "OPTIONS"):
        if request.headers.get("X-AgileFlow") != "1":
            return JSONResponse({"detail": "X-AgileFlow header required"}, 403)
        if (
            "transfer-encoding" in request.headers
            or int(request.headers.get("content-length", "0")) > 65536
        ):
            return JSONResponse({"detail": "Request too large"}, 413)
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    return response


@app.exception_handler(IntegrityError)
async def conflict(request, exc):
    return JSONResponse({"detail": "Duplicate email, project key or membership"}, 409)


@app.exception_handler(RequestValidationError)
async def invalid(request, exc):
    error = exc.errors()[0]
    return JSONResponse({"detail": f"{error['loc'][-1]}: {error['msg']}"}, 422)


@app.get("/health")
def health():
    return {"status": "ok"}
