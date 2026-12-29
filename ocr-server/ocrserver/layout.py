"""Cuts a straightened page into small readable pieces.

The Urdu model was not trained on whole forms or tables, so each table cell and each few lines
of text are read separately. Row numbers are kept, so the app knows which field a cell belongs to.
"""
from dataclasses import dataclass

import cv2
import numpy as np

MAX_STORY_LINES = 3  # lines of running text read in one go


@dataclass
class Block:
    kind: str  # header | cell | footer | story
    box: tuple  # x, y, w, h
    row: int = 0
    role: str = ""


def to_gray(img):
    return img if img.ndim == 2 else cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)


def ink_mask(gray):
    k = max(31, (min(gray.shape) // 25) | 1)
    return cv2.adaptiveThreshold(gray, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY_INV, k, 15)


def tilt(img):
    """Angle in degrees of the page's ruled lines (0 when there are too few to be sure)."""
    gray = to_gray(img)
    k = min(1.0, 1100 / gray.shape[1])
    small = cv2.resize(gray, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
    ink = cv2.adaptiveThreshold(small, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY_INV, 31, 10)
    # keep only short level strokes: pieces of ruled lines survive this, most writing does not
    ink = cv2.morphologyEx(ink, cv2.MORPH_OPEN, np.ones((1, 12), np.uint8))
    w = ink.shape[1]
    found = cv2.HoughLinesP(ink, 1, np.pi / 1440, threshold=w // 8, minLineLength=w // 5, maxLineGap=12)
    if found is None:
        return 0.0
    angles = [float(np.degrees(np.arctan2(y2 - y1, x2 - x1))) for x1, y1, x2, y2 in found.reshape(-1, 4)]
    angles = [a for a in angles if abs(a) < 8]
    return float(np.median(angles)) if len(angles) >= 4 else 0.0


def straighten(img):
    angle = tilt(img)
    if abs(angle) < 0.1:
        return img
    h, w = img.shape[:2]
    turn = cv2.getRotationMatrix2D((w / 2, h / 2), angle, 1)
    return cv2.warpAffine(img, turn, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


def straight_lines(ink):
    h, w = ink.shape
    joined = cv2.dilate(ink, np.ones((3, 3), np.uint8))
    horizontal = cv2.morphologyEx(joined, cv2.MORPH_OPEN, np.ones((1, max(40, w // 14)), np.uint8))
    vertical = cv2.morphologyEx(joined, cv2.MORPH_OPEN, np.ones((max(30, h // 28), 1), np.uint8))
    return horizontal, vertical


def find_cells(ink):
    """Boxes enclosed by ruled lines, grouped in rows from top to bottom, each row right to left."""
    h, w = ink.shape
    horizontal, vertical = straight_lines(ink)
    grid = cv2.dilate(cv2.bitwise_or(horizontal, vertical), np.ones((5, 5), np.uint8))
    count, _, stats, _ = cv2.connectedComponentsWithStats(cv2.bitwise_not(grid), connectivity=4)
    boxes = []
    for i in range(1, count):
        x, y, bw, bh, area = stats[i]
        touches_edge = x <= 1 or y <= 1 or x + bw >= w - 1 or y + bh >= h - 1
        if touches_edge or bw < w * 0.02 or bh < h * 0.012 or area < 0.6 * bw * bh:
            continue
        boxes.append((int(x), int(y), int(bw), int(bh)))
    # a box around other boxes is the paper or an outer frame, not a cell
    boxes = [b for b in boxes if not any(o is not b and b[0] <= o[0] and b[1] <= o[1] and b[0] + b[2] >= o[0] + o[2] and b[1] + b[3] >= o[1] + o[3] for o in boxes)]
    rows = []
    for b in sorted(boxes, key=lambda b: b[1] + b[3] / 2):
        mid = b[1] + b[3] / 2
        if rows and abs(mid - rows[-1]["mid"]) < 0.5 * min(b[3], rows[-1]["h"]):
            rows[-1]["cells"].append(b)
        else:
            rows.append({"mid": mid, "h": b[3], "cells": [b]})
    return [sorted(r["cells"], key=lambda b: -b[0]) for r in rows], grid


def text_lines(ink, box):
    """Vertical extents of the printed lines inside a box."""
    x, y, w, h = box
    part = ink[y : y + h, x : x + w]
    if part.size == 0:
        return []
    # specks of dust should not count as text
    part = cv2.morphologyEx(part, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
    profile = (part > 0).sum(axis=1).astype(float)
    if profile.max() < 3:
        return []
    win = max(3, h // 200)
    profile = np.convolve(profile, np.ones(win) / win, mode="same")
    on = profile > max(2.0, 0.04 * np.percentile(profile[profile > 0], 95))
    runs, start = [], None
    for i, v in enumerate(np.append(on, False)):
        if v and start is None:
            start = i
        elif not v and start is not None:
            runs.append([start, i])
            start = None
    if not runs:
        return []
    tall = float(np.median([b - a for a, b in runs if b - a > 4] or [1]))
    merged = []
    for a, b in runs:  # dots and tails that float free belong to the nearest line
        if merged and (a - merged[-1][1] < 0.12 * tall or b - a < 0.35 * tall):
            merged[-1][1] = b
        else:
            merged.append([a, b])
    out = []
    for a, b in merged:
        if b - a > 0.3 * tall:
            out += split_touching(part, a, b)
    return [(y + a, y + b) for a, b in out]


def split_touching(part, a, b):
    """Nastaliq lines often overlap, which makes several lines look like one tall one. They are separated at the
    emptiest height between them, using the regular distance from line to line."""
    height = b - a
    if height < 60:
        return [(a, b)]
    dark = (part[a:b] > 0).sum(axis=1).astype(float)
    dark = np.convolve(dark, np.ones(5) / 5, mode="same")
    wave = dark - dark.mean()
    similar = np.correlate(wave, wave, "full")[height - 1 :]
    if similar[0] <= 0:
        return [(a, b)]
    similar /= similar[0]
    low = max(24, part.shape[1] // 90)
    peaks = [i for i in range(low, height * 2 // 3) if similar[i] == similar[max(0, i - 8) : i + 9].max() and similar[i] > 0.15]
    if not peaks:
        return [(a, b)]
    step = peaks[0]
    count = int(round(height / step))
    if count < 2:
        return [(a, b)]
    cuts, at = [0], 0
    while height - at > 1.5 * step:
        lo, hi = int(at + 0.65 * step), int(min(height - 1, at + 1.35 * step))
        at = lo + int(np.argmin(dark[lo:hi]))
        cuts.append(at)
    cuts.append(height)
    return [(a + p, a + q) for p, q in zip(cuts, cuts[1:])]


def crop_box(ink, x0, y0, x1, y1, pad):
    """Shrinks a region to its ink and adds a small margin."""
    h, w = ink.shape
    x0, y0, x1, y1 = max(0, int(x0)), max(0, int(y0)), min(w, int(x1)), min(h, int(y1))
    ys, xs = np.nonzero(ink[y0:y1, x0:x1])
    if len(xs) < 12:
        return None
    a, b = max(0, x0 + xs.min() - pad), max(0, y0 + ys.min() - pad)
    c, d = min(w, x0 + xs.max() + pad), min(h, y0 + ys.max() + pad)
    return int(a), int(b), int(c - a), int(d - b)


def find_blocks(img):
    gray = to_gray(img)
    ink = ink_mask(gray)
    h, w = ink.shape
    pad = max(6, w // 160)
    edge = max(4, w // 200)
    rows, grid = find_cells(ink)
    clean = cv2.bitwise_and(ink, cv2.bitwise_not(grid))
    clean[:edge], clean[-edge:], clean[:, :edge], clean[:, -edge:] = 0, 0, 0, 0
    # the FIR form has numbered rows of three cells: number | printed heading | value
    table = [r for r in rows if 2 <= len(r) <= 4]
    blocks = []

    def running_text(kind, top, bottom, group):
        lines = text_lines(clean, (0, top, w, bottom - top))
        for i in range(0, len(lines), group):
            part = lines[i : i + group]
            box = crop_box(clean, 0, part[0][0] - pad // 2, w, part[-1][1] + pad // 2, pad)
            if box:
                blocks.append(Block(kind, box))

    if len(table) < 3:
        running_text("text", 0, h, MAX_STORY_LINES)
        return blocks

    top = min(c[1] for c in table[0])
    bottom = max(c[1] + c[3] for c in table[-1])
    running_text("header", 0, top - 2, 1)
    for n, row in enumerate(table, 1):
        x, y, bw, bh = row[-1]  # Urdu reads right to left, so the value is the left-most cell
        box = crop_box(clean, x + 2, y + 2, x + bw - 2, y + bh - 2, pad)
        if box:
            blocks.append(Block("cell", box, row=n, role="value"))
    # first line under the table is the officer's signature line, the second the "enter below" note
    below = text_lines(clean, (0, bottom + 2, w, h - bottom - 2))
    if below:
        box = crop_box(clean, 0, below[0][0] - pad // 2, w, below[0][1] + pad // 2, pad)
        if box:
            blocks.append(Block("footer", box))
        if len(below) > 1:
            running_text("story", below[1][0] - 1, h, MAX_STORY_LINES)
    return blocks
