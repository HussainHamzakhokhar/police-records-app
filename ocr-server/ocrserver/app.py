"""The small web service the phone talks to. Run behind HTTPS (see README)."""
import os
import time
from collections import defaultdict, deque

import cv2
import numpy as np
from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from starlette.concurrency import run_in_threadpool

from . import __version__
from .devices import Devices
from .jobs import Busy, Jobs
from .waraq import Waraq

MAX_BYTES = 6 * 1024 * 1024
MAX_SIDE = 3200
JOBS_PER_HOUR = int(os.environ.get("JOBS_PER_HOUR", "30"))
APP_ORIGINS = ["https://localhost"] + [o for o in os.environ.get("EXTRA_ORIGINS", "").split(",") if o]


class Limiter:
    def __init__(self, count, seconds):
        self.count, self.seconds, self.seen = count, seconds, defaultdict(deque)

    def allow(self, key):
        now, q = time.time(), self.seen[key]
        while q and now - q[0] > self.seconds:
            q.popleft()
        if len(q) >= self.count:
            return False
        q.append(now)
        return True


def decode(data):
    """Opens a JPEG or PNG, refusing anything else and anything unreasonably large."""
    if not (data[:3] == b"\xff\xd8\xff" or data[:8] == b"\x89PNG\r\n\x1a\n"):
        raise HTTPException(415, "Send a JPEG or PNG picture")
    img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        raise HTTPException(415, "The picture could not be opened")
    if max(img.shape[:2]) > MAX_SIDE or min(img.shape[:2]) < 64:
        raise HTTPException(413, "The picture has the wrong size")
    return img


def create_app(devices=None, reader=None, jobs=None):
    os.environ.setdefault("OPENCV_IO_MAX_IMAGE_PIXELS", str(MAX_SIDE * MAX_SIDE))
    devices = devices or Devices(os.environ.get("DATA_DIR", "./data"))
    reader = reader or Waraq(os.environ.get("LLAMA_URL", "http://127.0.0.1:8081"))
    jobs = jobs or Jobs(reader)
    pair_limit, job_limit = Limiter(10, 900), Limiter(JOBS_PER_HOUR, 3600)
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    app.add_middleware(CORSMiddleware, allow_origins=APP_ORIGINS, allow_methods=["GET", "POST", "DELETE"], allow_headers=["Authorization", "Content-Type"])

    @app.middleware("http")
    async def no_store(request, call_next):
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        return response

    def device(authorization: str = Header("")):
        found = devices.check(authorization.removeprefix("Bearer ").strip())
        if not found:
            raise HTTPException(401, "This phone is not connected to the server")
        return found

    @app.get("/v1/health")
    def health():
        return {"ok": True, "version": __version__, "modelReady": reader.ready()}

    @app.get("/v1/me")
    def me(_: str = Depends(device)):
        return {"ok": True}

    @app.post("/v1/pair")
    async def pair(request: Request):
        # one shared limit: guessing codes must stay hopeless from any number of addresses
        if not pair_limit.allow("all"):
            raise HTTPException(429, "Too many tries. Wait 15 minutes.")
        body = await request.body()
        if len(body) > 200:
            raise HTTPException(413, "Too long")
        token = devices.pair(body.decode("utf-8", "ignore"))
        if not token:
            raise HTTPException(403, "The code is wrong or has expired")
        return {"token": token}

    @app.post("/v1/jobs", status_code=202)
    async def add(request: Request, who: str = Depends(device)):
        if not job_limit.allow(who):
            raise HTTPException(429, "Hourly limit reached")
        data = bytearray()
        async for chunk in request.stream():
            data += chunk
            if len(data) > MAX_BYTES:
                raise HTTPException(413, "The picture is too large")
        image = await run_in_threadpool(decode, bytes(data))
        try:
            return {"id": jobs.add(who, image)}
        except Busy as e:
            raise HTTPException(503, f"The server is busy: {e}") from None

    @app.get("/v1/jobs/{job_id}")
    def status(job_id: str, who: str = Depends(device)):
        out = jobs.get(job_id, who)
        if out is None:
            raise HTTPException(404, "Not found")
        return out

    @app.delete("/v1/jobs/{job_id}")
    def cancel(job_id: str, who: str = Depends(device)):
        return {"deleted": jobs.drop(job_id, who)}

    return app
