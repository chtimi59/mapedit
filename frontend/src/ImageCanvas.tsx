import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { ImageMeta, Rect } from './api'
import { Handler } from './components/Handler'

import {
  POINT_COLORS,
  type Settings,
  type CurrentPlanche,
  type Pt,
  type RegisteredOutline,
  type RenderOverlay,
} from './types'

const CLICK_MOVE_THRESHOLD_PX = 4
interface Props {
  label?: string

  imageUrl: string
  hidden?: boolean
  meta: ImageMeta

  settings: Settings

  points: Pt[]
  onPointsChange: (next: Pt[]) => void
  onPointDragEnd?: () => void

  renders?: RenderOverlay[]
  currentPlanche?: CurrentPlanche
  registeredOutlines?: RegisteredOutline[]
  onOutlineClick?: (name: string|null) => void
}

export interface ImageCanvasHandle {
  /** Visible rectangle, in original-image pixels, clamped to image bounds. */
  getVisibleRect: () => Rect
}

interface View {
  zoom: number
  offX: number
  offY: number
}

// SVG <polygon> "points" attribute: "x1,y1 x2,y2 ...".
function polygonPoints(pts: Pt[]): string {
  return pts.map(([x, y]) => `${x},${y}`).join(' ')
}

const ImageCanvas = forwardRef<ImageCanvasHandle, Props>(function ImageCanvas(
  {
    label,
    imageUrl,
    hidden,
    meta,

    settings,

    points,
    onPointsChange,
    onPointDragEnd,

    renders,
    currentPlanche,
    registeredOutlines,
    onOutlineClick,
  },
  ref,
) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const [view, setView] = useState<View>({ zoom: 1, offX: 0, offY: 0 })
  const [draggingPoint, setDraggingPoint] = useState<number | null>(null)
  const [panning, setPanning] = useState(false)
  const dragRef = useRef<{ startX: number; startY: number; startView: View } | null>(null)
  const fittedRef = useRef<string>('')

  // fit image once per imageUrl
  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    if (fittedRef.current === imageUrl) return
    const W = host.clientWidth
    const H = host.clientHeight
    const iw = meta.width * meta.scale
    const ih = meta.height * meta.scale
    const z = Math.min(W / iw, H / ih) * 0.95
    const offX = (W - iw * z) / 2
    const offY = (H - ih * z) / 2
    setView({ zoom: z, offX, offY })
    fittedRef.current = imageUrl
  }, [imageUrl, meta.width, meta.height, meta.scale])

  // Combined original-pixel -> screen scale factor (meta.scale: server preview
  // vs. original size; zoom: user pan/zoom). Everything is drawn in a single
  // <g> carrying this transform, in the same original-pixel coordinates the
  // backend already hands us (outline, points) -- no per-point sx/sy math.
  const scale = view.zoom * meta.scale

  const screenToOriginal = (sx: number, sy: number): Pt => {
    const px = (sx - view.offX) / view.zoom
    const py = (sy - view.offY) / view.zoom
    return [px / meta.scale, py / meta.scale]
  }

  useImperativeHandle(
    ref,
    () => ({
      getVisibleRect: (): Rect => {
        const host = hostRef.current
        if (!host) {
          return { x: 0, y: 0, width: meta.width, height: meta.height }
        }
        const [x0, y0] = screenToOriginal(0, 0)
        const [x1, y1] = screenToOriginal(host.clientWidth, host.clientHeight)
        const cx0 = Math.max(0, Math.min(x0, meta.width))
        const cy0 = Math.max(0, Math.min(y0, meta.height))
        const cx1 = Math.max(0, Math.min(x1, meta.width))
        const cy1 = Math.max(0, Math.min(y1, meta.height))
        return { x: cx0, y: cy0, width: cx1 - cx0, height: cy1 - cy0 }
      },
    }),
    [view, meta.width, meta.height, meta.scale],
  )

  const onMouseDown = (e: React.MouseEvent) => {
    setPanning(true)
    dragRef.current = { startX: e.clientX, startY: e.clientY, startView: view }
  }

  const onMouseMove = (e: React.MouseEvent) => {
    if (draggingPoint !== null) {
      const rect = hostRef.current!.getBoundingClientRect()
      const orig = screenToOriginal(e.clientX - rect.left, e.clientY - rect.top)
      const next = points.slice()
      next[draggingPoint] = orig
      onPointsChange(next)
    } else if (panning && dragRef.current) {
      const dx = e.clientX - dragRef.current.startX
      const dy = e.clientY - dragRef.current.startY
      setView({
        zoom: dragRef.current.startView.zoom,
        offX: dragRef.current.startView.offX + dx,
        offY: dragRef.current.startView.offY + dy,
      })
    }
  }

  const onMouseUp = () => {
    if (draggingPoint !== null) onPointDragEnd?.()
    setDraggingPoint(null)
    setPanning(false)
    // dragRef is intentionally left as-is (not nulled): a registered-outline
    // polygon's onClick fires right after this and still needs it to tell a
    // real click apart from the end of a pan drag. The next mousedown
    // overwrites it.
  }

  const onOutlinePolygonClick = (e: React.MouseEvent, name: string) => {
    e.stopPropagation()
    const start = dragRef.current
    const moved = start ? Math.hypot(e.clientX - start.startX, e.clientY - start.startY) : Infinity
    if (moved < CLICK_MOVE_THRESHOLD_PX) onOutlineClick?.(name)
  }

  const onBackgroundClick = (e: React.MouseEvent) => {
    e.stopPropagation()
    const start = dragRef.current
    const moved = start ? Math.hypot(e.clientX - start.startX, e.clientY - start.startY) : Infinity
    if (moved < CLICK_MOVE_THRESHOLD_PX) onOutlineClick?.(null)
  }

  // attach non-passive wheel listener (React's onWheel is passive in modern browsers)
  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const handler = (e: WheelEvent) => {
      e.preventDefault()
      const rect = host.getBoundingClientRect()
      const sx = e.clientX - rect.left
      const sy = e.clientY - rect.top
      const factor = Math.exp(-e.deltaY * 0.0015)
      setView((v) => {
        const newZoom = Math.max(0.02, Math.min(40, v.zoom * factor))
        const newOffX = sx - (sx - v.offX) * (newZoom / v.zoom)
        const newOffY = sy - (sy - v.offY) * (newZoom / v.zoom)
        return { zoom: newZoom, offX: newOffX, offY: newOffY }
      })
    }
    host.addEventListener('wheel', handler, { passive: false })
    return () => host.removeEventListener('wheel', handler)
  }, [])

  let className = 'canvas-host'
  if (panning) className += ' grabbing'
  if (draggingPoint !== null) className += ' point-drag'

  return (
    <div
      ref={hostRef}
      className={className}
      onMouseDown={onMouseDown}
      onMouseMove={onMouseMove}
      onMouseUp={onMouseUp}
      onMouseLeave={onMouseUp}
    >
      {label && <div className="pane-label">{label}</div>}
      <svg className="canvas-svg"  onClick={(e) => onBackgroundClick(e)}>
        <g transform={`translate(${view.offX} ${view.offY}) scale(${scale})`}>

          {/* image */}
          {!hidden &&
            <image href={imageUrl} x={0} y={0} width={meta.width} height={meta.height} />
          }

          {/* renders */}
          {settings.showRenders && renders?.map((r) => (
            <image
              key={r.name}
              href={r.url}
              x={r.meta.x}
              y={r.meta.y}
              width={r.meta.width}
              height={r.meta.height}
              opacity={r.opacity}
            />
          ))}

          {/* currentPlanche */}
          {currentPlanche && currentPlanche.layerState !== 'ignore' && (
            // A plain SVG <image> silently drops the perspective (w-divide) part
            // of a CSS matrix3d transform and renders only its affine
            // approximation -- visibly wrong once a homography has real
            // projective skew. A plain HTML <img>, which has full 3D-transform
            // support, warps correctly; <foreignObject> is what lets an HTML
            // element live inside the SVG scene.
            <foreignObject
              x={0}
              y={0}
              width={currentPlanche.meta.width}
              height={currentPlanche.meta.height}
              style={{ overflow: 'visible' }}
            >
              <img
                src={currentPlanche.imageUrl}
                alt=""
                width={currentPlanche.meta.width}
                height={currentPlanche.meta.height}
                style={{
                  display: 'block',
                  opacity: currentPlanche.layerState,
                  transformOrigin: '0 0',
                  transform: currentPlanche.matrix3d || undefined,
                }}
              />
            </foreignObject>
          )}

          {/* debug outline */}
          {settings.showDbgOutline && meta.outline && meta.outline.length > 1 && (
            <polygon points={polygonPoints(meta.outline)} className="own-outline" strokeWidth={2 / scale} />
          )}

          {/* outlines */}
          {registeredOutlines?.map((ro) => (
            <g key={ro.name} opacity={settings.showRegisteredOutlines ? 1 : 0}>
              {ro.outline.length > 1 && (
                <polygon
                  points={polygonPoints(ro.outline)}
                  className={
                    ro.name === currentPlanche?.name ? 'registered-polygon current' : 'registered-polygon'
                  }
                  strokeWidth={1.5 / scale}
                  onClick={(e) => onOutlinePolygonClick(e, ro.name)}
                />
              )}
              {ro.points.map(([x, y], i) => (
                <circle key={i} cx={x} cy={y} r={3 / scale} className="registered-point" />
              ))}
            </g>
          ))}

          {/* handlers */}
          {(currentPlanche || !registeredOutlines) && points.map((p, i) => (

              Handler({ p, i, scale, color: POINT_COLORS[i], setDraggingPoint })
          )).filter((_p, i) => (i<settings.handlersCount))}
        </g>
      </svg>
    </div>
  )
})

export default ImageCanvas
