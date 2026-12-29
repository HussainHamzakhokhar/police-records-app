"""Run: python -m unittest discover -s tests   (no model needed; the reader is replaced by a stand-in)"""
import io
import sys
import tempfile
import time
import unittest
from contextlib import redirect_stdout
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).parent.parent))
from ocrserver.devices import Devices  # noqa: E402
from ocrserver.jobs import RESULT_SECONDS, Busy, Jobs  # noqa: E402
from ocrserver.layout import find_blocks, straighten, tilt  # noqa: E402
from ocrserver.waraq import Waraq, is_looping, prepare  # noqa: E402


class Reader:
    def ready(self):
        return True

    def read(self, img, line_height=None):
        return "SECRET-TEXT", 90


class Broken(Reader):
    def read(self, img, line_height=None):
        raise ValueError("SECRET-TEXT")


def form():
    img = np.full((1200, 1600, 3), 255, np.uint8)
    put = lambda s, x, y: cv2.putText(img, s, (x, y), cv2.FONT_HERSHEY_SIMPLEX, 1.1, (0, 0, 0), 3)
    put("TITLE LINE", 600, 90)
    put("No 1   Station   District", 300, 180)
    for i in range(6):
        cv2.line(img, (100, 240 + i * 90), (1500, 240 + i * 90), (0, 0, 0), 3)
    for x in (100, 900, 1400, 1500):
        cv2.line(img, (x, 240), (x, 690), (0, 0, 0), 3)
    for i in range(5):
        put(str(i + 1), 1430, 300 + i * 90), put("heading", 950, 300 + i * 90), put(f"value {i}", 150, 300 + i * 90)
    put("signature", 1000, 770), put("(enter below)", 600, 850)
    for i in range(4):
        put("story text goes here and on", 150, 930 + i * 65)
    return img


class DeviceTests(unittest.TestCase):
    def test_code_works_once_and_can_be_revoked(self):
        with tempfile.TemporaryDirectory() as d:
            dev = Devices(d)
            code = dev.new_code("Phone")
            token = dev.pair(code.lower())
            self.assertIsNone(dev.pair(code))
            who = dev.check(token)
            self.assertTrue(who)
            self.assertNotIn(token, (Path(d) / "devices.json").read_text())
            dev.revoke(who)
            self.assertIsNone(dev.check(token))
            self.assertIsNone(dev.check(""))


class LayoutTests(unittest.TestCase):
    def test_form(self):
        kinds = [(b.kind, b.row) for b in find_blocks(form())]
        self.assertEqual([k for k in kinds if k[0] == "cell"], [("cell", i) for i in range(1, 6)])
        self.assertEqual([k[0] for k in kinds].count("header"), 2)
        self.assertEqual([k[0] for k in kinds].count("footer"), 1)
        self.assertGreaterEqual([k[0] for k in kinds].count("story"), 1)

    def test_tilted_page(self):
        page = cv2.copyMakeBorder(form(), 60, 60, 60, 60, cv2.BORDER_CONSTANT, value=(255, 255, 255))
        h, w = page.shape[:2]
        for angle in (-2.0, 1.3):
            turned = cv2.warpAffine(page, cv2.getRotationMatrix2D((w / 2, h / 2), angle, 1), (w, h), borderValue=(255, 255, 255))
            self.assertAlmostEqual(tilt(turned), -angle, delta=0.3)
            cells = [b.row for b in find_blocks(straighten(turned)) if b.kind == "cell"]
            self.assertEqual(cells, [1, 2, 3, 4, 5])

    def test_blank_page(self):
        self.assertEqual(find_blocks(np.full((800, 600, 3), 255, np.uint8)), [])


class JobTests(unittest.TestCase):
    def test_picture_and_text_are_dropped(self):
        jobs = Jobs(Reader(), start=False)
        j = jobs.add("a", form())
        self.assertRaises(Busy, jobs.add, "a", form())
        jobs.run(j)
        self.assertIsNone(jobs.jobs[j]["image"])
        self.assertIsNone(jobs.get(j, "b"))  # another phone cannot collect it
        self.assertEqual(jobs.get(j, "a")["state"], "finished")
        self.assertEqual(jobs.jobs, {})  # collected, so nothing is left

    def test_uncollected_text_expires(self):
        jobs = Jobs(Reader(), start=False)
        j = jobs.add("a", form())
        jobs.run(j)
        jobs.expire(time.time() + RESULT_SECONDS + 1)
        self.assertEqual(jobs.jobs, {})

    def test_failure_leaks_nothing(self):
        jobs, out = Jobs(Broken(), start=False), io.StringIO()
        j = jobs.add("a", form())
        with redirect_stdout(out):
            jobs.run(j)
        self.assertNotIn("SECRET", out.getvalue())
        self.assertIsNone(jobs.jobs[j]["image"])
        self.assertEqual(jobs.get(j, "a")["state"], "failed")


class ReaderTests(unittest.TestCase):
    def test_sizes_and_confidence(self):
        h, w = prepare(np.zeros((30, 200, 3), np.uint8), 20).shape[:2]
        self.assertEqual((h % 32, w % 32), (0, 0))
        self.assertTrue(is_looping("کے بعد " * 9))
        self.assertGreater(Waraq._confidence([{"logprob": -0.001}] * 9), 95)
        self.assertLess(Waraq._confidence([{"logprob": -0.001}] * 9 + [{"logprob": -3}]), 60)


class WebTests(unittest.TestCase):
    def test_whole_visit(self):
        try:
            from fastapi.testclient import TestClient
        except Exception:
            self.skipTest("httpx is not installed")
        from ocrserver.app import create_app
        with tempfile.TemporaryDirectory() as d:
            dev = Devices(d)
            c = TestClient(create_app(dev, Reader(), Jobs(Reader())))
            jpg = cv2.imencode(".jpg", form())[1].tobytes()
            self.assertEqual(c.post("/v1/jobs", content=jpg).status_code, 401)
            self.assertEqual(c.post("/v1/pair", content="WRONG").status_code, 403)
            h = {"Authorization": "Bearer " + c.post("/v1/pair", content=dev.new_code("P")).json()["token"]}
            self.assertEqual(c.post("/v1/jobs", content=b"%PDF", headers=h).status_code, 415)
            self.assertEqual(c.post("/v1/jobs", content=b"x" * (7 << 20), headers=h).status_code, 413)
            job = c.post("/v1/jobs", content=jpg, headers=h).json()["id"]
            for _ in range(50):
                r = c.get(f"/v1/jobs/{job}", headers=h).json()
                if r["state"] == "finished":
                    break
                time.sleep(0.1)
            self.assertEqual(len([b for b in r["blocks"] if b["kind"] == "cell"]), 5)
            self.assertEqual(c.get(f"/v1/jobs/{job}", headers=h).status_code, 404)


if __name__ == "__main__":
    unittest.main()
