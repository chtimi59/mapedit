from __future__ import annotations

import logging

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .tools.colors import ensure_colors
from .tools.config import PROJECT_ROOT, MAPEDIT_DIRNAME, reload_config

from .api.compose import router as compose_router
from .api.images import get_image_meta, router as images_router
from .api.registration import router as registration_router


logging.basicConfig(
    level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s"
)

app = FastAPI(title="mapedit", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(images_router)
app.include_router(registration_router)
app.include_router(compose_router)


@app.get("/api/version")
def api_version() -> JSONResponse:
    return JSONResponse({"version": "0.1.0"})

@app.get("/api/projects")
def api_list_projects() -> JSONResponse:
    """Working directories under PROJECT_ROOT that look like mapedit projects
    (i.e. carry a .mapedit directory), for the project-picker UI."""
    if not PROJECT_ROOT.is_dir():
        raise HTTPException(status_code=500, detail="No project root")
    projects = sorted(
        p.name
        for p in PROJECT_ROOT.iterdir()
        if p.is_dir() and (p / MAPEDIT_DIRNAME).is_dir()
    )
    return JSONResponse({"projects": projects})


# A bit more than just getting project config...
@app.get("/api/projects/{project}")
def api_config(project: str) -> JSONResponse:
    try:
        cfg = reload_config(project)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))

    # compute and cache color correction for all planches in the project, if not already done
    ensure_colors(cfg)

    # ensure that all images have their meta cached, so that the front-end can get the outline of each image without having to request it separately
    ref_meta = get_image_meta(cfg, cfg.reference)
    for name in cfg.images:
        get_image_meta(cfg, name)  # ensure meta is cached for all images

    return JSONResponse(
        {
            "reference": cfg.reference,
            "images": cfg.images,
            "reference_meta": ref_meta.model_dump(),
        }
    )
