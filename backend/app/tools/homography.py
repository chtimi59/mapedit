from __future__ import annotations

import cv2
import numpy as np


def compute_matrix(
    points_ref: list[list[float]],
    points_target: list[list[float]],
    points_count: int | None = None,
) -> list[float]:
    assert points_count is not None
    assert len(points_ref) >= points_count
    assert len(points_target) >= points_count

    if points_count == 1:
        dx = points_ref[0][0] - points_target[0][0]
        dy = points_ref[0][1] - points_target[0][1]
        H = [
            1.0, 0.0, float(dx),
            0.0, 1.0, float(dy),
            0.0, 0.0, 1.0
        ]
        return H

    if points_count == 2:
        # Similarity transformation (Rotation -> Scale -> Translation)

        # Vector U: from source point 1 to source point 2
        x1, y1 = points_ref[0][0], points_ref[0][1]
        x2, y2 = points_ref[1][0], points_ref[1][1]
        Ux, Uy = x2 - x1, y2 - y1

        # Vector V: image of vector U
        X1, Y1 = points_target[0][0], points_target[0][1]
        X2, Y2 = points_target[1][0], points_target[1][1]
        Vx, Vy = X2 - X1, Y2 - Y1

        d = Vx*Vx + Vy*Vy # |V|^2

        if d < 1e-9:
            # two points looks are identical, then we can only translate
            return [
                1.0, 0.0, float(x1 - X1),
                0.0, 1.0, float(y1 - Y1),
                0.0, 0.0, 1.0
            ]

        # dot product => cos(theta) * |U| * |V|
        a = (Vx * Ux + Vy * Uy) / d
        # cross product => sin(theta) * |U| * |V|
        b = (Vx * Uy - Vy * Ux) / d

        # Calcul de la translation associée
        tx = x1 - (a * X1 - b * Y1)
        ty = y1 - (b * X1 + a * Y1)

        return [
            float(a), float(-b), float(tx),
            float(b), float(a),  float(ty),
            0.0,      0.0,       1.0
        ]

    if points_count == 4:
        """H maps target (planche) pixels directly into reference-original
        pixels — no scale factor baked in. Any scale/crop needed at render time
        is applied on top of this matrix in compose.py, never here."""
        src = np.array(points_target, dtype=np.float64)
        dst = np.array(points_ref, dtype=np.float64)
        H = cv2.getPerspectiveTransform(src.astype(np.float32), dst.astype(np.float32))
        return [float(v) for v in H.flatten().tolist()]

    raise ValueError("Unknown projection type")
