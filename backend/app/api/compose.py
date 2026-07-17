from __future__ import annotations

from functools import lru_cache
from cachetools import cached, LRUCache
from cachetools.keys import hashkey
import logging
import re
import time
from pathlib import Path

import cv2
import numpy as np
from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse, JSONResponse, Response
from PIL import Image
from pydantic import BaseModel

from ..tools.config import Config, get_config
from ..tools.colors import ColorStore, apply_correction, get_correction, load_colors
from ..tools.meta import ImageMeta
from .registration import load_registrations, RegistrationStore

Image.MAX_IMAGE_PIXELS = None  # disables the warning

router = APIRouter()
logger = logging.getLogger(__name__)

# A plain filename: no path separators, no ".."/"." traversal tricks.
_SAFE_NAME_RE = re.compile(r"^[A-Za-z0-9._-]+$")
_FMT_PNG_RGBA = "PNG-RGBA"
_FMT_PNG_JPEG = "JPEG"
_ALLOWED_FORMAT = [
    {"type": _FMT_PNG_RGBA, "ext": [".png"]},
    {"type": _FMT_PNG_JPEG, "ext": [".jpg", ".jpeg"]},
]


def _meta_path(image_path: Path) -> Path:
    return image_path.parent / f"{image_path.name}.json"


def _validate_output_basename(name: str) -> str:
    if not name or name in (".", "..") or not _SAFE_NAME_RE.fullmatch(name):
        raise HTTPException(status_code=400, detail=f"Invalid output name: {name!r}")
    return name


@lru_cache(maxsize=15)
def _imread(path) -> np.ndarray:
    data = np.fromfile(str(path), dtype=np.uint8)
    img = cv2.imdecode(data, cv2.IMREAD_UNCHANGED)
    if img is None:
        raise HTTPException(status_code=500, detail=f"Cannot read {path}")
    return img


def _ensure_bgra(img: np.ndarray) -> np.ndarray:
    if img.ndim == 2:
        return cv2.cvtColor(img, cv2.COLOR_GRAY2BGRA)
    if img.shape[2] == 3:
        return cv2.cvtColor(img, cv2.COLOR_BGR2BGRA)
    return img


def _warp_aa(img: np.ndarray, H: np.ndarray, out_w: int, out_h: int) -> np.ndarray:
    """Perspective warp with anti-aliasing for minification.

    warpPerspective only offers INTER_LINEAR/CUBIC, which alias badly when the
    transform shrinks the source: thin lines fall between samples and break
    into dots. We estimate the source->dst scale from the linear part of H and,
    when it is a minification, pre-shrink the source with INTER_AREA (proper
    area averaging) before warping the smaller image with a compensated matrix.
    """
    scale = float(np.sqrt(abs(np.linalg.det(H[:2, :2]))))  # dst px per src px
    if scale < 1.0:  # minification -> pre-filter to avoid dotted thin lines
        f = 1.0 / scale  # source px per dst px
        new_w = max(1, int(round(img.shape[1] / f)))
        new_h = max(1, int(round(img.shape[0] / f)))
        # Actual scale used (rounding may differ slightly per axis).
        fx = img.shape[1] / new_w
        fy = img.shape[0] / new_h
        img = cv2.resize(img, (new_w, new_h), interpolation=cv2.INTER_AREA)
        # src coord = S @ small coord, so warp the small image with H @ S.
        S = np.array([[fx, 0, 0], [0, fy, 0], [0, 0, 1]], dtype=np.float64)
        H = H @ S
    return cv2.warpPerspective(
        img,
        H,
        (out_w, out_h),
        flags=cv2.INTER_LINEAR,
        borderMode=cv2.BORDER_CONSTANT,
        borderValue=(0, 0, 0, 0),
    )


def _crop_transform(x: float, y: float, scale: float) -> np.ndarray:
    """Maps registration.yml's stored matrix output space (reference-original
    pixels — homography.py bakes in no scale) into this request's canvas
    space (_crop, at this request's scale): scale the point, then
    translate the crop's top-left to canvas-pixel (0, 0)."""
    return np.array(
        [[scale, 0, -x * scale], [0, scale, -y * scale], [0, 0, 1]], dtype=np.float64
    )


def _footprint_intersects_canvas(
    full_h: np.ndarray, img_path, canvas_w: int, canvas_h: int
) -> bool:
    """Whether the source image, warped by full_h, can land inside the
    canvas. Reads only the image header (via Pillow) to get its size, so
    planches outside the render area never pay for a full decode + warp."""
    with Image.open(img_path) as img:
        w, h = img.width, img.height
    corners = np.array([[0, 0], [w, 0], [w, h], [0, h]], dtype=np.float64).reshape(
        -1, 1, 2
    )
    warped_corners = cv2.perspectiveTransform(corners, full_h).reshape(-1, 2)
    x0, y0 = warped_corners.min(axis=0)
    x1, y1 = warped_corners.max(axis=0)
    return x1 > 0 and y1 > 0 and x0 < canvas_w and y0 < canvas_h


def generateur_de_cle(img_path: Path, full_h: np.ndarray, canvas_w: int, canvas_h: int):
    full_h_hashable = tuple(full_h.ravel())
    return hashkey(img_path, full_h_hashable, canvas_w, canvas_h)


@cached(cache=LRUCache(maxsize=128), key=generateur_de_cle)
def _warp_to_canvas_real(
    img_path: Path, full_h: np.ndarray, canvas_w: int, canvas_h: int
) -> np.ndarray:
    img = _imread(img_path)
    img = _ensure_bgra(img)
    return _warp_aa(img, full_h, canvas_w, canvas_h)


def _warp_to_canvas(
    cfg: Config,
    registrations: RegistrationStore,
    name: str,
    crop_transform: np.ndarray,
    canvas_w: int,
    canvas_h: int,
) -> np.ndarray | None:
    start = time.perf_counter()

    entry = registrations.images.get(name)
    if entry is None or entry.matrix is None:
        return None
    H = np.array(entry.matrix, dtype=np.float64).reshape(3, 3)
    full_h = crop_transform @ H
    img_path = cfg.image(name)
    if not _footprint_intersects_canvas(full_h, img_path, canvas_w, canvas_h):
        return None

    result = _warp_to_canvas_real(img_path, full_h, canvas_w, canvas_h)
    print("    wrap: %.1fms" % ((time.perf_counter() - start) * 1000))
    return result


def _apply_color_norm_opt(
    warped: np.ndarray, colors: ColorStore, name: str
) -> np.ndarray:
    """Correct `warped`'s colors onto the common target anchors (see
    couleur.fr.md), or return it unchanged if this planche hasn't been
    analyzed yet."""
    correction = get_correction(colors, name)
    if correction is None:
        return warped
    gain, offset = correction
    return apply_correction(warped, gain, offset)


def _apply_mask_opt(warped: np.ndarray) -> None:
    """Keep only fully-opaque source pixels; anything else is treated as
    fully transparent. Fixes INTER_LINEAR/INTER_AREA producing soft alpha
    edges that would otherwise leak partially-hidden source pixels in."""
    alpha = warped[:, :, 3]
    alpha[alpha <= 254] = 0


def _overlay(canvas: np.ndarray, warped: np.ndarray, opacity: float) -> None:
    """Source-over alpha compositing of `warped` onto `canvas`, scaling the
    source alpha by `opacity`."""
    start = time.perf_counter()
    src_a = (warped[:, :, 3].astype(np.float64) / 255.0) * opacity
    dst_a = canvas[:, :, 3].astype(np.float64) / 255.0
    mask = src_a > 0
    if np.any(mask):
        src_a_m = src_a[mask][:, None]
        dst_a_m = dst_a[mask][:, None]
        src_rgb = warped[:, :, :3][mask].astype(np.float64)
        dst_rgb = canvas[:, :, :3][mask].astype(np.float64)
        out_rgb = src_rgb * src_a_m + dst_rgb * (1 - src_a_m)
        out_a = src_a_m[:, 0] + dst_a_m[:, 0] * (1 - src_a_m[:, 0])
        canvas[:, :, :3][mask] = np.clip(out_rgb, 0, 255).astype(np.uint8)
        canvas[:, :, 3][mask] = np.clip(out_a * 255.0, 0, 255).astype(np.uint8)
    print("    overlay: %.1fms" % ((time.perf_counter() - start) * 1000))


class Rect(BaseModel):
    x: float
    y: float
    width: float
    height: float


class PlancheParam(BaseModel):
    name: str
    opacity: float  # 0.5 or 1.0; "ignore" planches are simply omitted


class ComposeParameters(BaseModel):
    output_basename: str
    format: str
    crop: Rect
    width: int
    planches: list[PlancheParam]
    ref_image_opt: bool
    mask_opt: bool
    color_norm_opt: bool


@router.post("/api/compose/{project}")
def post_compose(project: str, parameters: ComposeParameters) -> JSONResponse:
    start = time.perf_counter()

    try:
        cfg = get_config(project)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))

    name = _validate_output_basename(parameters.output_basename)
    output_format = next(
        (f for f in _ALLOWED_FORMAT if f["type"] == parameters.format), None
    )
    if output_format is None:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported output format: {parameters.format}",
        )

    crop = parameters.crop
    scale = float(parameters.width) / float(crop.width)
    canvas_w = max(1, int(round(crop.width * scale)))
    canvas_h = max(1, int(round(crop.height * scale)))
    canvas = np.zeros((canvas_h, canvas_w, 4), dtype=np.uint8)

    registrations = load_registrations(cfg)

    if parameters.ref_image_opt:
        # Add reference image
        ref = _ensure_bgra(_imread(cfg.image(cfg.reference)))
        rx0 = max(0, int(round(crop.x)))
        ry0 = max(0, int(round(crop.y)))
        rx1 = min(ref.shape[1], int(round(crop.x + crop.width)))
        ry1 = min(ref.shape[0], int(round(crop.y + crop.height)))
        if rx1 > rx0 and ry1 > ry0:
            ref_crop = ref[ry0:ry1, rx0:rx1]
            resized = cv2.resize(
                ref_crop, (canvas_w, canvas_h), interpolation=cv2.INTER_AREA
            )
            canvas[:, :, :3] = resized[:, :, :3]
            canvas[:, :, 3] = 255

    crop_transform = _crop_transform(crop.x, crop.y, scale)
    colors = load_colors(cfg) if parameters.color_norm_opt else None
    composed = []
    skipped = []

    print("prepare: %.1fms" % ((time.perf_counter() - start) * 1000))

    for planche in parameters.planches:
        start_planche = time.perf_counter()
        # Add planches
        warped = _warp_to_canvas(
            cfg, registrations, planche.name, crop_transform, canvas_w, canvas_h
        )
        if warped is None:
            skipped.append(planche.name)
            continue
        if colors is not None:
            warped = _apply_color_norm_opt(warped, colors, planche.name)
        if parameters.mask_opt:
            _apply_mask_opt(warped)
        _overlay(canvas, warped, planche.opacity)
        composed.append(planche.name)
        print(
            "planche %s: %.1fms"
            % (planche.name, (time.perf_counter() - start_planche) * 1000)
        )

    # Save the render to disk
    bgr = cv2.cvtColor(canvas, cv2.COLOR_BGRA2BGR)
    cfg.output.mkdir(parents=True, exist_ok=True)
    out_filename = f"{name}{output_format['ext'][0]}"
    out_path = cfg.output / out_filename
    print(f"save to {out_path}")
    if output_format["type"] == _FMT_PNG_RGBA:
        ok, buf = cv2.imencode(".png", canvas)
        if not ok:
            raise HTTPException(status_code=500, detail="PNG encode failed")
        buf.tofile(str(out_path))
    if output_format["type"] == _FMT_PNG_JPEG:
        ok, buf = cv2.imencode(".jpg", bgr, [cv2.IMWRITE_JPEG_QUALITY, 92])
        if not ok:
            raise HTTPException(status_code=500, detail="JPEG encode failed")
        buf.tofile(str(out_path))

    # Sidecar describing this render's placement in the reference frame
    ImageMeta(
        x=int(round(crop.x)),
        y=int(round(crop.y)),
        width=int(round(crop.width)),
        height=int(round(crop.height)),
        scale=scale,
        outline=[],  # todo
    ).write(_meta_path(out_path))

    print("total: %.1fms" % ((time.perf_counter() - start) * 1000))
    return JSONResponse(
        {
            "output": name,
            "width": canvas_w,
            "height": canvas_h,
            "composed": composed,
            "skipped": skipped,
        }
    )


class OutputInfo:
    def __init__(self, project: str, name: str):
        self.cfg = get_config(project)
        safe_name = _validate_output_basename(name)
        self.image = self.cfg.output / safe_name
        self.meta = _meta_path(self.image)

    def check(self):
        if not self.image.is_file():
            raise ValueError(f"No such output: {self.image.name}")
        if not self.meta.is_file():
            raise ValueError(f"No meta for: {self.image.name}")

    @property
    def media_type(self) -> str | None:
        return (
            "image/png" if self.image.suffix.lower() == ".png" else "image/jpeg"
        )  # needed ?

    def read_meta(self) -> ImageMeta:
        return ImageMeta.read(self.meta)


@router.get("/api/compose/{project}/{name}/meta")
def get_compose_output_meta(project: str, name: str) -> ImageMeta:
    try:
        info = OutputInfo(project, name)
        info.check()
        return info.read_meta()
    except ValueError as e:
        print(str(e))
        raise HTTPException(status_code=404, detail=str(e))


@router.get("/api/compose/{project}/{name:path}")
def get_compose_output(project: str, name: str) -> Response:
    print(f"get_compose_output({project}, {name})")
    try:
        info = OutputInfo(project, name)
        info.check()
        return FileResponse(info.image, media_type=info.media_type)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


@router.delete("/api/compose/{project}/{name:path}")
def delete_output(project: str, name: str) -> Response:
    try:
        info = OutputInfo(project, name)
        info.meta.unlink(missing_ok=True)
        info.image.unlink(missing_ok=True)
        return JSONResponse({"deleted": name})
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


@router.get("/api/compose/{project}")
def get_compose_outputs(project: str) -> Response:
    print(f"get_compose_outputs({project})")
    try:
        cfg = get_config(project)
        found_files = (
            sorted(p for p in cfg.output.iterdir() if p.is_file())
            if cfg.output.is_dir()
            else []
        )
        filter_files_with_meta = filter(lambda p: _meta_path(p).is_file(), found_files)
        outputs = [p.name for p in filter_files_with_meta]
        return JSONResponse({"outputs": outputs})
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
