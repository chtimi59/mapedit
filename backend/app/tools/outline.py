from __future__ import annotations

# Outline detection: trace a closed polyline around the object an image carries
# in its alpha channel (a scanned map "planche" on a transparent background).
# See contour.fr.md for a full explanation of the method (in French).
#
# The classic contour-detection pipeline, kept deliberately minimal for its
# didactic value (see CLAUDE.md):
#   1. Binarize the alpha channel with a fixed threshold -> object mask.
#   2. cv2.findContours(RETR_EXTERNAL, ...) -> the outer boundary of each blob
#      (interior holes are ignored, which is what "surround the object" means).
#   3. cv2.contourArea filters anti-aliasing dust and counts real objects.
#   4. cv2.approxPolyDP (Ramer-Douglas-Peucker) simplifies the boundary while
#      preserving its shape.
#
# When there is no alpha channel, when detection fails, or when several
# distinct objects are present, the outline degrades to the trivial rectangle
# spanning the whole image frame.

import cv2
import numpy as np

# Alpha at/above this is "object". Intentionally lower than colors.ALPHA_OPAQUE
# (200) and compose's <=254 mask: for *surrounding* the object we want the most
# forgiving cut, at the 50%-alpha isoline.
ALPHA_THRESHOLD = 127
# Ignore contours smaller than this fraction of the image area (anti-alias
# dust). A genuine second object above this fraction => "multiple objects".
MIN_AREA_FRAC = 0.005
# Douglas-Peucker tolerance as a fraction of the contour perimeter.
# Lower = more faithful to irregular/torn edges; higher = cleaner polygon.
APPROX_EPSILON_FRAC = 0.002
# A near-fully-opaque image has no interesting outline -> trivial rectangle.
FULL_COVER_FRAC = 0.999


def rect_outline(x: int, y: int, width: int, height: int) -> list[list[int]]:
    """Closed polyline around the axis-aligned rectangle [x, x+width] x [y, y+height],
    wound the same way as frame_rectangle (which is the x=y=0 case)."""
    return [[x, y], [x, y + height], [x + width, y + height], [x + width, y]]


def frame_rectangle(width: int, height: int) -> list[list[int]]:
    """The trivial outline: the whole image frame."""
    return rect_outline(0, 0, width, height)


def compute_outline(image: np.ndarray, width: int, height: int) -> list[list[int]]:
    """Closed polyline (original-pixel coords) around the opaque object.

    Falls back to the frame rectangle when there is no usable alpha channel,
    when the alpha mask is (near-)empty or (near-)full, or when more than one
    distinct object is present.
    """
    # No alpha channel (grayscale or BGR) -> trivial rectangle.
    if image.ndim != 3 or image.shape[2] != 4:
        return frame_rectangle(width, height)

    alpha = image[:, :, 3]
    mask = (alpha >= ALPHA_THRESHOLD).astype(np.uint8)

    covered = int(cv2.countNonZero(mask))
    if covered == 0 or covered >= FULL_COVER_FRAC * width * height:
        return frame_rectangle(width, height)  # empty or basically the frame

    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    min_area = MIN_AREA_FRAC * width * height
    objects = [c for c in contours if cv2.contourArea(c) >= min_area]
    if len(objects) != 1:  # 0 = failure, >=2 = multiple objects
        return frame_rectangle(width, height)

    contour = objects[0]
    epsilon = APPROX_EPSILON_FRAC * cv2.arcLength(contour, True)
    approx = cv2.approxPolyDP(contour, epsilon, True)
    if len(approx) < 3:  # degenerate -> not a usable polygon
        return frame_rectangle(width, height)
    return [[int(x), int(y)] for [[x, y]] in approx]
