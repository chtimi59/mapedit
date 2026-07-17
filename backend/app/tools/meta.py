from __future__ import annotations

from pathlib import Path

from pydantic import BaseModel

from .outline import rect_outline


class ImageMeta(BaseModel):
    """Where a raster sits in some reference frame: it covers pixels
    [x, x+width] x [y, y+height] of that frame, and was rasterized at `scale`
    (frame px -> raster px). `outline` bounds the actual content within that
    rectangle (an alpha-detected outline, or just the rectangle itself).

    Shared JSON sidecar shape for two producers, each writing one next to the
    raster it describes:
    - images.py's preview cache, x=y=0 (an image's own frame)
    - compose.py's render output, the reference-frame crop rectangle
    """

    x: int
    y: int
    width: int
    height: int
    scale: float
    outline: list[list[int]]

    @classmethod
    def for_rect(cls, x: int, y: int, width: int, height: int, scale: float) -> "ImageMeta":
        """The trivial case: outline = the rectangle itself (no alpha detection)."""
        return cls(x=x, y=y, width=width, height=height, scale=scale, outline=rect_outline(x, y, width, height))

    def write(self, path: Path) -> None:
        path.write_text(self.model_dump_json(), encoding="utf-8")

    @classmethod
    def read(cls, path: Path) -> "ImageMeta":
        return cls.model_validate_json(path.read_text(encoding="utf-8"))
