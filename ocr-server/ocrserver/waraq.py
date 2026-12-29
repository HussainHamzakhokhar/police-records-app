"""Reads one small picture with the Waraq Urdu model through a local llama.cpp server."""
import base64
import math
import re

import cv2
import requests

PROMPT = "Transcribe the Urdu text in this image exactly. Output only the text."
MAX_PIXELS = 1_254_400
MIN_PIXELS = 65_536
STEP = 32  # the vision model works on 32-pixel squares


class ModelError(RuntimeError):
    pass


def prepare(img, line_height=None):
    """Scales a crop to the size the model reads best and pads it to whole squares."""
    h, w = img.shape[:2]
    scale = 1.0
    if line_height:
        scale = min(3.0, max(0.5, 64 / line_height))
    if h * w * scale * scale < MIN_PIXELS:
        scale = math.sqrt(MIN_PIXELS / (h * w))
    if h * w * scale * scale > MAX_PIXELS:
        scale = math.sqrt(MAX_PIXELS / (h * w))
    if abs(scale - 1) > 0.02:
        img = cv2.resize(img, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC if scale > 1 else cv2.INTER_AREA)
    h, w = img.shape[:2]
    right, down = -w % STEP, -h % STEP
    return cv2.copyMakeBorder(img, 0, down, 0, right, cv2.BORDER_REPLICATE)


def is_looping(text):
    """Vision models sometimes repeat a phrase for ever; such text must not be trusted."""
    return re.search(r"(.{4,60}?)\1{4,}", text, re.S) is not None


class Waraq:
    def __init__(self, url, timeout=600):
        self.url = url.rstrip("/")
        self.timeout = timeout
        self._marker = None

    def ready(self):
        try:
            return requests.get(f"{self.url}/health", timeout=3).status_code == 200
        except requests.RequestException:
            return False

    def marker(self):
        if not self._marker:
            props = requests.get(f"{self.url}/props", timeout=10).json()
            self._marker = props.get("media_marker") or "<__media__>"
        return self._marker

    def read(self, img, line_height=None, max_tokens=512):
        ok, png = cv2.imencode(".png", prepare(img, line_height))
        if not ok:
            raise ModelError("picture could not be prepared")
        body = {
            "prompt": {
                "prompt_string": f"<|im_start|>user\n{self.marker()}{PROMPT}<|im_end|>\n<|im_start|>assistant\n",
                "multimodal_data": [base64.b64encode(png.tobytes()).decode()],
            },
            "n_predict": max_tokens, "temperature": 0, "top_k": 1, "n_probs": 1,
            "stream": False, "cache_prompt": False,
        }
        try:
            r = requests.post(f"{self.url}/completion", json=body, timeout=self.timeout)
            r.raise_for_status()
            data = r.json()
        except (requests.RequestException, ValueError) as e:
            raise ModelError(type(e).__name__) from None  # never carries document content
        text = (data.get("content") or "").strip()
        cut = data.get("stop_type") == "limit" or data.get("truncated") is True
        conf = self._confidence(data.get("completion_probabilities"))
        if cut or is_looping(text):
            conf = min(conf, 20)
        return text, conf

    @staticmethod
    def _confidence(probs):
        """0-100 from how sure the model was of each piece; the weakest pieces count most."""
        values = []
        for p in probs or []:
            if "logprob" in p:
                values.append(math.exp(min(0.0, p["logprob"])))
            elif "prob" in p:
                values.append(p["prob"])
        if not values:
            return 50
        values.sort()
        weakest = values[: max(1, len(values) // 10)]
        return round(100 * (0.5 * sum(values) / len(values) + 0.5 * sum(weakest) / len(weakest)))
