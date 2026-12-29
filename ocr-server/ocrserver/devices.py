"""Which phones may use the server.

An administrator makes a one-time code on the server; typing it in the app gives that phone its own key.
Only hashes are stored here, so this file cannot be used to get in. Each phone can be removed separately.
"""
import hashlib
import json
import os
import secrets
import tempfile
import threading
import time
from pathlib import Path

CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # no 0/O/1/I/L, they are easily confused
CODE_MINUTES = 15


def _hash(value):
    return hashlib.sha256(value.encode()).hexdigest()


class Devices:
    def __init__(self, folder):
        self.path = Path(folder) / "devices.json"
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.lock = threading.Lock()

    def _load(self):
        try:
            return json.loads(self.path.read_text())
        except FileNotFoundError:
            return {"codes": {}, "devices": {}}

    def _save(self, data):
        fd, tmp = tempfile.mkstemp(dir=self.path.parent)
        with os.fdopen(fd, "w") as f:
            json.dump(data, f, indent=1)
        os.chmod(tmp, 0o600)
        os.replace(tmp, self.path)

    def new_code(self, name):
        code = "".join(secrets.choice(CODE_LETTERS) for _ in range(10))
        with self.lock:
            data = self._load()
            now = time.time()
            data["codes"] = {k: v for k, v in data["codes"].items() if v["until"] > now}
            data["codes"][_hash(code)] = {"name": name, "until": now + CODE_MINUTES * 60}
            self._save(data)
        return f"{code[:5]}-{code[5:]}"

    def pair(self, code):
        """Uses up a code and returns a new key, or None."""
        h = _hash("".join(c for c in code.upper() if c.isalnum()))
        with self.lock:
            data = self._load()
            entry = data["codes"].pop(h, None)
            if not entry or entry["until"] < time.time():
                return None
            token = secrets.token_urlsafe(32)
            data["devices"][secrets.token_hex(3)] = {"name": entry["name"], "key": _hash(token), "since": time.strftime("%Y-%m-%d")}
            self._save(data)
        return token

    def check(self, token):
        h = _hash(token or "")
        for device_id, d in self._load()["devices"].items():
            if secrets.compare_digest(d["key"], h):
                return device_id
        return None

    def list(self):
        return {k: (v["name"], v["since"]) for k, v in self._load()["devices"].items()}

    def revoke(self, device_id):
        with self.lock:
            data = self._load()
            found = data["devices"].pop(device_id, None)
            if found:
                self._save(data)
        return bool(found)
