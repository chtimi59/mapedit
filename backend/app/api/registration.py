from __future__ import annotations

# "Registration" = image registration: the geometric alignment of an image
# onto the reference frame (4 control points + the resulting homography
# matrix). Not user/account registration. See README.md "Terminology".

from threading import Lock
from typing import Optional

import cv2
import numpy as np
from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse

import yaml
from pydantic import BaseModel, Field

from ..tools.config import Config, get_config
from ..tools.homography import compute_matrix
from .images import get_image_meta

router = APIRouter()

_LOCK = Lock()


class RegistrationEntry(BaseModel):
    points_ref: list[list[float]]
    points_target: list[list[float]]
    matrix: list[float]
    outline: Optional[list[list[float]]] = None


class RegistrationStore(BaseModel):
    images: dict[str, RegistrationEntry] = Field(default_factory=dict)


def load_registrations(cfg: Config) -> RegistrationStore:
    if not cfg.registration.exists():
        return RegistrationStore()
    with open(cfg.registration, "r", encoding="utf-8") as f:
        raw = yaml.safe_load(f) or {}
    return RegistrationStore.model_validate(raw)


def save_registrations(cfg: Config, store: RegistrationStore) -> None:
    cfg.registration.parent.mkdir(parents=True, exist_ok=True)
    data = store.model_dump(exclude_none=True)
    with open(cfg.registration, "w", encoding="utf-8") as f:
        yaml.safe_dump(data, f, sort_keys=False, default_flow_style=False)


class RegistrationUpdate(BaseModel):
    points_ref: list[list[float]]
    points_target: list[list[float]]
    points_count: int | None
    matrix: list[float] | None


def update_registration(
    cfg: Config,
    name: str,
    data: RegistrationUpdate,
) -> RegistrationEntry:
    with _LOCK:
        store = load_registrations(cfg)
        if name not in cfg.images:
            raise HTTPException(status_code=404, detail=f"Unknown image: {name}")
        if data.matrix is None and data.points_count is None:
            raise HTTPException(
                status_code=400, detail="both matrix and points_count are unspecified"
            )
        if data.points_count is not None:
            if len(data.points_ref) < data.points_count:
                raise HTTPException(
                    status_code=400, detail="points_ref/points_count inconsistency"
                )
            if len(data.points_target) < data.points_count:
                raise HTTPException(
                    status_code=400, detail="points_target/points_count inconsistency"
                )

        matrix = (
            compute_matrix(data.points_ref, data.points_target, data.points_count)
            if data.matrix is None
            else data.matrix
        )

        entry = RegistrationEntry(
            points_ref=data.points_ref,
            points_target=data.points_target,
            matrix=matrix,
        )

        store.images[name] = entry

        save_registrations(cfg, store)
        entry.outline = _get_outline(cfg, name, entry.matrix)
        return entry


def _get_outline(cfg: Config, name: str, matrix: list[float]) -> list[list[float]]:
    H = np.array(matrix, dtype=np.float64).reshape(3, 3)
    meta = get_image_meta(cfg, name)  # cached: reuses the sidecar outline
    outline = np.array(meta.outline, dtype=np.float64).reshape(-1, 1, 2)
    projected = cv2.perspectiveTransform(outline, H).reshape(-1, 2)
    return [[float(x), float(y)] for x, y in projected]


@router.post(
    "/api/registration/{project}/{name:path}", response_model=RegistrationEntry
)
def add_registration(
    project: str, name: str, body: RegistrationUpdate
) -> RegistrationEntry:
    try:
        cfg = get_config(project)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    if name not in cfg.images:
        raise HTTPException(status_code=404, detail=f"Unknown image: {name}")
    return update_registration(cfg=cfg, name=name, data=body)


@router.get("/api/registration/{project}")
def api_registration(project: str, with_outline: bool = False) -> JSONResponse:
    try:
        cfg = get_config(project)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    store = load_registrations(cfg)
    if with_outline:
        for name, entry in store.images.items():
            entry.outline = _get_outline(cfg, name, entry.matrix)
    return JSONResponse(store.model_dump(exclude_none=True))
