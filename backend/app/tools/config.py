from __future__ import annotations

from functools import lru_cache
from pathlib import Path

import yaml
from pydantic import BaseModel


# Root directory under which each subfolder is one project's working
# directory, e.g. PROJECT_ROOT / "cadastre_1938".
PROJECT_ROOT = Path(r"C:\dev\zippp")

# Marker subdirectory that identifies a working directory as a mapedit project.
MAPEDIT_DIRNAME = ".mapedit"


class Config(BaseModel):
    working_dir: Path
    reference: str
    images: list[str]

    @property
    def registration(self) -> Path:
         return self.working_dir / MAPEDIT_DIRNAME / "registration.yml"

    @property
    def color(self) -> Path:
         return self.working_dir / MAPEDIT_DIRNAME / "color.yml"

    @property
    def cache(self) -> Path:
        return self.working_dir / MAPEDIT_DIRNAME / ".cache" / "preview"

    @property
    def output(self) -> Path:
        return self.working_dir / MAPEDIT_DIRNAME / "output"

    def image(self, name: str) -> Path:
        return self.working_dir / name



def _config_path(project: str) -> Path:
    mapedit_dir = PROJECT_ROOT / project / MAPEDIT_DIRNAME
    if not mapedit_dir.is_dir():
        raise ValueError(f"Unknown project: {project}")
    return mapedit_dir / "config.yml"


@lru_cache(maxsize=None)
def get_config(project: str) -> Config:
    config_path = _config_path(project)
    if not config_path.exists():
        raise ValueError(f"Missing config.yml for project: {project}")
    with open(config_path, "r", encoding="utf-8") as f:
        data = yaml.safe_load(f)
    data["working_dir"] = PROJECT_ROOT / project
    return Config.model_validate(data)


def reload_config(project: str) -> Config:
    get_config.cache_clear()
    return get_config(project)
