from __future__ import annotations

# Per-planche color analysis, feeding the future color-normalization step
# (see couleur.fr.md for the method). Not applied to pixels yet: this module
# only computes and persists the statistics colors.yml needs to describe
# each planche's dynamic and the common target the whole set should be
# normalized towards.

import logging
import time
from pathlib import Path
from threading import Lock
from typing import Optional

import cv2
import numpy as np
import yaml
from pydantic import BaseModel, Field

logger = logging.getLogger(__name__)

from .config import Config

_LOCK = Lock()

# Opaque = alpha above this (soft mask edges excluded).
ALPHA_OPAQUE = 200
# Downsampling step for the analysis pass: percentiles are stable on a 1/64
# subsample and decoding dominates the cost anyway.
ANALYZE_STEP = 8
DARK_PCT, MID_PCT, BRIGHT_PCT = 10, 50, 90


class ChannelPercentiles(BaseModel):
    p10: float
    p50: float
    p90: float


class PlancheColorStats(BaseModel):
    b: ChannelPercentiles
    g: ChannelPercentiles
    r: ChannelPercentiles


class ColorStore(BaseModel):
    images: dict[str, PlancheColorStats] = Field(default_factory=dict)
    target: Optional[PlancheColorStats] = None


def _imread(path: Path) -> np.ndarray:
    # np.fromfile + imdecode handles non-ASCII Windows paths.
    buf = np.fromfile(str(path), dtype=np.uint8)
    img = cv2.imdecode(buf, cv2.IMREAD_UNCHANGED)
    if img is None:
        raise ValueError(f"Failed to decode image: {path}")
    return img


def _analyze(src: Path) -> PlancheColorStats:
    """Per-channel [p10, p50, p90] percentiles of the planche's opaque pixels."""
    start = time.perf_counter()
    img = _imread(src)[::ANALYZE_STEP, ::ANALYZE_STEP]
    if img.ndim == 3 and img.shape[2] == 4:
        pixels = img[img[:, :, 3] > ALPHA_OPAQUE][:, :3]
    else:
        pixels = img.reshape(-1, img.shape[-1] if img.ndim == 3 else 1)[:, :3]
    percentiles = np.percentile(
        pixels.astype(np.float64), [DARK_PCT, MID_PCT, BRIGHT_PCT], axis=0
    )
    channels = {}
    for i, channel in enumerate("bgr"):  # OpenCV channel order
        channels[channel] = ChannelPercentiles(
            p10=float(percentiles[0, i]),
            p50=float(percentiles[1, i]),
            p90=float(percentiles[2, i]),
        )

    logger.info("%s - %.1fms", src.name, (time.perf_counter() - start) * 1000)
    return PlancheColorStats(**channels)


def _compute_target(stats: list[PlancheColorStats]) -> PlancheColorStats:
    """Per-channel median of each anchor across planches, so no single
    planche (over/under-exposed) dictates the common look."""
    channels = {}
    for channel in "bgr":
        values = np.array(
            [
                [
                    getattr(s, channel).p10,
                    getattr(s, channel).p50,
                    getattr(s, channel).p90,
                ]
                for s in stats
            ]
        )
        median = np.median(values, axis=0)
        channels[channel] = ChannelPercentiles(
            p10=float(median[0]), p50=float(median[1]), p90=float(median[2])
        )
    return PlancheColorStats(**channels)


def get_correction(
    store: ColorStore, name: str
) -> Optional[tuple[np.ndarray, np.ndarray]]:
    """Per-channel (gain, offset) in BGR order mapping `name`'s anchors onto
    the store's target anchors (see couleur.fr.md), or None if either the
    planche or the target isn't analyzed yet."""
    stats = store.images.get(name)
    if stats is None or store.target is None:
        return None
    dark = np.array([stats.b.p10, stats.g.p10, stats.r.p10])
    bright = np.array([stats.b.p90, stats.g.p90, stats.r.p90])
    t_dark = np.array([store.target.b.p10, store.target.g.p10, store.target.r.p10])
    t_bright = np.array([store.target.b.p90, store.target.g.p90, store.target.r.p90])
    gain = (t_bright - t_dark) / (bright - dark)
    offset = t_dark - gain * dark
    return gain, offset


def apply_correction(
    img: np.ndarray, gain: np.ndarray, offset: np.ndarray
) -> np.ndarray:
    """Apply a per-channel affine color correction to a BGR(A) image. The
    alpha channel, if any, is left untouched."""
    out = img.copy()
    color = out[:, :, :3].astype(np.float32)
    color = color * gain.astype(np.float32) + offset.astype(np.float32)
    out[:, :, :3] = np.clip(color, 0, 255).astype(np.uint8)
    return out


def save_colors(cfg: Config, store: ColorStore) -> None:
    cfg.color.parent.mkdir(parents=True, exist_ok=True)
    data = store.model_dump(exclude_none=True)
    with open(cfg.color, "w", encoding="utf-8") as f:
        yaml.safe_dump(data, f, sort_keys=False, default_flow_style=False)


def load_colors(cfg: Config,) -> ColorStore:
    if not cfg.color.exists():
        return ColorStore()
    with open(cfg.color, "r", encoding="utf-8") as f:
        raw = yaml.safe_load(f) or {}
    return ColorStore.model_validate(raw)

def ensure_colors(cfg: Config) -> ColorStore:
    """Load or compute the color analysis for all planches in a project, and
    compute the common target for the whole set. Returns the store."""
    with _LOCK:
        store = load_colors(cfg)
        has_changed = False

        current = list(store.images.keys())
        for image in current:
            if image not in cfg.images:
                logger.info("%s - removed", image)
                del store.images[image]
                has_changed = True

        for image in cfg.images:
            if image in store.images:
                continue
            store.images[image] = _analyze(cfg.image(image))
            has_changed = True

        if not has_changed and store.target is not None:
            return store

        store.target = _compute_target(list(store.images.values()))
        save_colors(cfg, store)

    return store
