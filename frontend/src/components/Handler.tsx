import type { Pt } from '../types'

const HANDLE_RADIUS_PX = 9
const HANDLE_HIT_RADIUS_PX = HANDLE_RADIUS_PX * 1.3

interface Props {
    p: Pt
    i: number
    scale: number
    color: string
    setDraggingPoint: (i: number | null) => void
}

export function Handler({ p, i, scale, color, setDraggingPoint }: Props) {
    return (<g key={i}>
        {/* Invisible, larger hit target -- the visible dot below is too
                  small to reliably grab with the mouse on its own. */}
        <circle
            cx={p[0]}
            cy={p[1]}
            r={HANDLE_HIT_RADIUS_PX / scale}
            className="handle-hit"
            onMouseDown={(e) => {
                e.stopPropagation()
                setDraggingPoint(i)
            }}
        />
        <circle
            cx={p[0]}
            cy={p[1]}
            r={HANDLE_RADIUS_PX / scale}
            fill={color}
            stroke="#000"
            strokeWidth={2 / scale}
            pointerEvents="none"
        />
        <line
            x1={p[0] - (HANDLE_RADIUS_PX + 4) / scale}
            y1={p[1]}
            x2={p[0] + (HANDLE_RADIUS_PX + 4) / scale}
            y2={p[1]}
            stroke="#fff"
            strokeWidth={1 / scale}
            pointerEvents="none"
        />
        <line
            x1={p[0]}
            y1={p[1] - (HANDLE_RADIUS_PX + 4) / scale}
            x2={p[0]}
            y2={p[1] + (HANDLE_RADIUS_PX + 4) / scale}
            stroke="#fff"
            strokeWidth={1 / scale}
            pointerEvents="none"
        />
    </g>)
}
