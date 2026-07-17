from __future__ import annotations


import logging
import time
from pathlib import Path

import cv2
import numpy as np
from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from ..tools.config import Config, get_config
from ..tools.meta import ImageMeta
from ..tools.outline import compute_outline

logger = logging.getLogger(__name__)


router = APIRouter()

PREVIEW_MAX_SIDE = 4000


def _resolve(cfg: Config, name: str) -> Path:
    img = cfg.image(name)
    if not img.is_file():
        raise HTTPException(status_code=404, detail=f"Unknown image: {name}")
    return img


def _preview_path(cfg: Config, name: str) -> Path:
    safe = name.replace("/", "_").replace("\\", "_")
    return cfg.cache / f"{safe}.png"


def _meta_path(cfg: Config, name: str) -> Path:
    safe = name.replace("/", "_").replace("\\", "_")
    return cfg.cache / f"{safe}.json"


def _ensure_preview(src: Path, dst: Path, meta: Path) -> ImageMeta:
    """Return this image's placement metadata and write the preview if stale.

    Avoids decoding the (large) source image when the cached preview and its
    sidecar metadata are already up to date with the source's mtime.
    """
    start = time.perf_counter()
    fresh = (
        dst.exists()
        and meta.exists()
        and dst.stat().st_mtime >= src.stat().st_mtime
        and meta.stat().st_mtime >= src.stat().st_mtime
    )
    if fresh:
        try:
            return ImageMeta.read(meta)
        except ValueError:
            pass  # older/corrupt sidecar -> fall through and recompute

    # Decode with alpha preserved so we can trace the object outline.
    img = cv2.imdecode(np.fromfile(str(src), dtype=np.uint8), cv2.IMREAD_UNCHANGED)
    if img is None:
        raise HTTPException(status_code=500, detail=f"Cannot read {src}")
    h, w = img.shape[:2]
    long_side = max(w, h)
    scale = 1.0 if long_side <= PREVIEW_MAX_SIDE else PREVIEW_MAX_SIDE / long_side

    outline = compute_outline(img, w, h)
    result = ImageMeta(x=0, y=0, width=w, height=h, scale=scale, outline=outline)

    dst.parent.mkdir(parents=True, exist_ok=True)
    if scale < 1.0:
        new_w, new_h = int(round(w * scale)), int(round(h * scale))
        preview = cv2.resize(img, (new_w, new_h), interpolation=cv2.INTER_AREA)
    else:
        preview = img
    ok, buf = cv2.imencode(".png", preview)
    if not ok:
        raise HTTPException(status_code=500, detail="Failed to encode preview")
    buf.tofile(str(dst))
    result.write(meta)

    logger.info("%s - %.1fms", src.name, (time.perf_counter() - start) * 1000)
    return result


def get_image_meta(cfg: Config, name: str) -> ImageMeta:
    src = _resolve(cfg, name)
    dst = _preview_path(cfg, name)
    meta = _meta_path(cfg, name)
    return _ensure_preview(src, dst, meta)


@router.get("/api/image/{project}/{name:path}/meta")
def image_meta(project: str, name: str):
    try:
        cfg = get_config(project)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    return get_image_meta(cfg, name)


@router.get("/api/image/{project}/{name:path}")
def image_preview(project: str, name: str) -> FileResponse:
    try:
        cfg = get_config(project)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))

    src = _resolve(cfg, name)
    dst = _preview_path(cfg, name)
    meta = _meta_path(cfg, name)
    _ensure_preview(src, dst, meta)
    return FileResponse(dst, media_type="image/jpeg")
