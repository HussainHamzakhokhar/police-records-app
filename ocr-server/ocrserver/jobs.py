"""Reading queue. Pictures and text exist only in this process's memory and are never written to disk or logged.

- the picture is dropped the moment reading ends (or fails, or is cancelled)
- the text is dropped as soon as the phone has collected it, or after RESULT_SECONDS if it never does
"""
import queue
import secrets
import threading
import time

from .layout import find_blocks, ink_mask, straighten, text_lines, to_gray

RESULT_SECONDS = 300
MAX_WAITING = 8


class Busy(Exception):
    pass


class Jobs:
    def __init__(self, reader, start=True):
        self.reader = reader
        self.jobs = {}
        self.queue = queue.Queue(maxsize=MAX_WAITING)
        self.lock = threading.Lock()
        if start:
            threading.Thread(target=self._work, daemon=True).start()
            threading.Thread(target=self._tidy, daemon=True).start()

    def add(self, device, image):
        with self.lock:
            if any(j["device"] == device and j["state"] in ("waiting", "reading") for j in self.jobs.values()):
                raise Busy("one document at a time")
            job_id = secrets.token_urlsafe(18)
            self.jobs[job_id] = {"device": device, "image": image, "state": "waiting", "done": 0, "total": 0, "result": None, "ended": None}
        try:
            self.queue.put_nowait(job_id)
        except queue.Full:
            self.drop(job_id, device)
            raise Busy("queue full") from None
        return job_id

    def get(self, job_id, device):
        """Progress, or the finished text (which is deleted from the server by this call)."""
        with self.lock:
            j = self.jobs.get(job_id)
            if not j or j["device"] != device:
                return None
            out = {"state": j["state"], "done": j["done"], "total": j["total"]}
            if j["state"] == "finished":
                out["blocks"] = j["result"]
            if j["state"] in ("finished", "failed"):
                del self.jobs[job_id]
            return out

    def drop(self, job_id, device):
        with self.lock:
            j = self.jobs.get(job_id)
            if not j or j["device"] != device:
                return False
            del self.jobs[job_id]
            return True

    def _work(self):
        while True:
            self.run(self.queue.get())

    def run(self, job_id):
        with self.lock:
            j = self.jobs.get(job_id)
            if not j:
                return
            image, j["image"] = j["image"], None
            j["state"] = "reading"
        try:
            image = straighten(image)
            blocks = find_blocks(image)
            j["total"] = len(blocks)
            ink = ink_mask(to_gray(image))
            result = []
            for b in blocks:
                if job_id not in self.jobs:  # the user cancelled
                    return
                x, y, w, h = b.box
                lines = text_lines(ink, b.box)
                tall = [e - s for s, e in lines]
                tall = [t for t in tall if t >= 0.5 * max(tall)]  # specks do not count
                height = sum(tall) / len(tall) if tall else None
                text, conf = self.reader.read(image[y : y + h, x : x + w], height)
                if text:
                    result.append({"kind": b.kind, "row": b.row, "role": b.role, "text": text, "conf": conf})
                j["done"] += 1
            j["result"], j["state"] = result, "finished"
        except Exception as e:  # only the kind of fault is reported, never the content
            j["state"] = "failed"
            print(f"reading failed: {type(e).__name__}", flush=True)
        finally:
            del image
            j["ended"] = time.time()

    def _tidy(self):
        while True:
            time.sleep(15)
            self.expire(time.time())

    def expire(self, now):
        with self.lock:
            for k in [k for k, j in self.jobs.items() if j["ended"] and now - j["ended"] > RESULT_SECONDS]:
                del self.jobs[k]
