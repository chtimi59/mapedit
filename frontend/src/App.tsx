import { useEffect, useMemo, useRef, useState } from 'react'
import ImageCanvas, { type ImageCanvasHandle } from './ImageCanvas'
import Header from './components/Header'
import Drawer from './components/Drawer'
import StatusBar from './components/StatusBar'
import RenderDialog from './components/RenderDialog'
import SettingsDialog from './components/SettingsDialog'
import UnsavedChangesDialog from './components/UnsavedChangesDialog'
import {
  composeOutputUrl,
  getComposeOutputMeta,
  getComposeOutputs,
  getConfig,
  getImageMeta,
  getRegistrations,
  imageUrl,
  postCompose,
  postRegistration,
  PROJECT,
  type AppConfig,
  type ComposeParameters,
  type RegistrationStore,
  type ImageMeta,
  type Rect,
} from './api'
import { matrix3dFromControlPoints } from './homography'
import type {
  CurrentPlanche,
  LayerState,
  Pt,
  RegisteredOutline,
  Settings,
  RenderOption,
} from './types'

const DEFAULT_SETTINGS: Settings = {
  handlersCount: 4,
  autoRegister: true,
  showLeftPane: true,
  showReferenceImage: true,
  showRenders: true,
  showRegisteredOutlines: true,
  showCurrentPlanche: true,
  showDbgOutline: true,
}

const DEFAULT_RENDER: RenderOption = {
  outputName: 'render',
  outputFormat: 'PNG-RGBA',
  width: 2000,
  refImageOpt: true,
  maskOpt: true,
  colorNormOpt: true,
  skipCurrentPlancheOpt: true
}


function formatElapsed(startMs: number): string {
  return `${((performance.now() - startMs) / 1000).toFixed(1)}s`
}

function defaultPoints(meta: ImageMeta): Pt[] {
  const w = meta.width
  const h = meta.height
  return [
    [w * 0.25, h * 0.25],
    [w * 0.75, h * 0.25],
    [w * 0.75, h * 0.75],
    [w * 0.25, h * 0.75],
  ]
}

export default function App() {
  const [cfg, setCfg] = useState<AppConfig | null>(null)

  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settings, setSettings] = useState(DEFAULT_SETTINGS)

  const [renderOpen, setRenderOpen] = useState(false)
  const [renderOpt, setRenderOpt] = useState(DEFAULT_RENDER)

  const [current, setCurrent] = useState<string | null>(null)

  const [registrations, setRegistrations] = useState<RegistrationStore | null>(null)
  const [pointsRef, setPointsRef] = useState<Pt[]>([])
  const [pointsTarget, setPointsTarget] = useState<Pt[]>([])
  const [renderCrop, setRenderCrop] = useState<Rect | null>(null)
  const [currentPlancheMatrix3d, setCurrentPlancheMatrix3d] = useState('')
  const [registeredOutlines, setRegisteredOutlines] = useState<RegisteredOutline[]>([])

  const [layerState, setLayerState] = useState<Record<string, LayerState>>({})
  const [renders, setRenders] = useState<{ name: string; url: string; meta: ImageMeta | null }[]>([])
  const [renderLayerState, setRenderLayerState] = useState<Record<string, LayerState>>({})

  const [isDirty, setIsDirty] = useState(false)
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null)
  const [isBusy, setBusy] = useState(false)
  const [status, setStatus] = useState('')

  const [targetMeta, setTargetMeta] = useState<ImageMeta | null>(null)
  const referenceRef = useRef<ImageCanvasHandle | null>(null)

  useEffect(() => {
    setBusy(true)
    setStatus('Loading, please wait...')
    const start = performance.now()
    Promise.all([getConfig(), getRegistrations()])
      .then(([c, regs]) => {
        setCfg(c)
        setRegistrations(regs)
        const seeded: Record<string, LayerState> = {}
        c.images.forEach((n) => {
          seeded[n] = 1.0
        })
        setLayerState(seeded)
        if (c.images.length > 0) setCurrent(c.images[0])
        setStatus(`Config loaded (${formatElapsed(start)})`)
        refreshRenders()
      })
      .catch((e) => setStatus(`config error: ${e.message} (${formatElapsed(start)})`))
      .finally(() => setBusy(false))
  }, [])

  useEffect(() => {
    if (!registrations) return
    const outlines: RegisteredOutline[] = Object.entries(registrations.images).map(([name, value]) => ({
      name,
      points: value.points_ref ?? [],
      outline: value.outline ?? [],
    }))
    setRegisteredOutlines(outlines)
  }, [registrations])

  useEffect(() => {
    if (!cfg || !current) return
    let cancelled = false
    setTargetMeta(null)
    setIsDirty(false)
      ; (async () => {
        try {
          const meta = await getImageMeta(current)
          if (cancelled) return
          setTargetMeta(meta)
          const entry = registrations?.images?.[current]
          const refDefault = defaultPoints(cfg.reference_meta)
          const tgtDefault = defaultPoints(meta)
          const nextRef = entry?.points_ref ?? refDefault
          const nextTarget = entry?.points_target ?? tgtDefault
          setPointsRef(nextRef)
          setPointsTarget(nextTarget)
          setCurrentPlancheMatrix3d(matrix3dFromControlPoints(nextTarget, nextRef, settings.handlersCount))
          setStatus('')
        } catch (e: any) {
          if (!cancelled) setStatus(`load error: ${e.message}`)
        }
      })()
    return () => {
      cancelled = true
    }
  }, [cfg, current, settings, settings.handlersCount, registrations])

  const refreshRenders = async () => {
    try {
      const names = await getComposeOutputs()
      const entries = await Promise.all(
        names.map(async (n) => ({
          name: n,
          url: `${composeOutputUrl(n)}?t=${Date.now()}`,
          meta: await getComposeOutputMeta(n),
        })),
      )
      setRenders(entries)
      setRenderLayerState((prev) => {
        const next: Record<string, LayerState> = {}
        entries.forEach((e) => {
          next[e.name] = prev[e.name] ?? 1.0
        })
        return next
      })
    } catch (e: any) {
      setStatus(`renders error: ${e.message}`)
    }
  }

  const updateRegistration = async (): Promise<boolean> => {
    if (!current) return false
    setBusy(true)
    setStatus('update Registration...')
    const start = performance.now()
    try {
      const res = await postRegistration(current, {
          points_ref: pointsRef,
          points_target: pointsTarget,
          points_count: settings.handlersCount,
          matrix: null
      })
      setRegistrations((prev) => ({
        images: {
          ...prev!.images,
          [current]: res,
        },
      }))
      setIsDirty(false)
      setStatus(`Matrix updated (${formatElapsed(start)})`)
      return true
    } catch (e: any) {
      setStatus(`update failed: ${e.message} (${formatElapsed(start)})`)
      return false
    } finally {
      setBusy(false)
    }
  }

  const onUpdate = async () => {
    await updateRegistration()
  }

  const onPointsRefChange = (pts: Pt[]) => {
    setPointsRef(pts)
    const sz = settings.handlersCount
    setCurrentPlancheMatrix3d(matrix3dFromControlPoints(pointsTarget, pts, sz))
    setIsDirty(true)
  }

  const onPointsTargetChange = (pts: Pt[]) => {
    setPointsTarget(pts)
    const sz = settings.handlersCount
    setCurrentPlancheMatrix3d(matrix3dFromControlPoints(pts, pointsRef, sz))
    setIsDirty(true)
  }

  const onPointDragEnd = () => {
    if (settings.autoRegister) updateRegistration()
  }

  const discardCurrentEdits = () => {
    if (!cfg || !current || !targetMeta) return
    const entry = registrations?.images?.[current]
    const refDefault = defaultPoints(cfg.reference_meta)
    const tgtDefault = defaultPoints(targetMeta)
    const nextRef = entry?.points_ref ?? refDefault
    const nextTarget = entry?.points_target ?? tgtDefault
    const sz = settings.handlersCount
    setPointsRef(nextRef)
    setPointsTarget(nextTarget)
    setCurrentPlancheMatrix3d(matrix3dFromControlPoints(nextTarget, nextRef, sz))
    setIsDirty(false)
  }

  const requireCleanBeforeAction = (action: () => void) => {
    if (!isDirty) {
      action()
    } else if (settings.autoRegister) {
      updateRegistration().then((ok) => {
        if (ok) action()
      })
    } else {
      setPendingAction(() => action)
    }
  }

  const onSelectCurrent = (name: string | null) => {
    if (name === current) return
    requireCleanBeforeAction(() => {
      setCurrent(name)
    })
  }

  const onConfirmUpdateAndProceed = async () => {
    const action = pendingAction
    setPendingAction(null)
    const ok = await updateRegistration()
    if (ok && action) action()
  }

  const onConfirmDiscardAndProceed = () => {
    const action = pendingAction
    setPendingAction(null)
    discardCurrentEdits()
    if (action) action()
  }

  const onLayerStateChange = (name: string, state: LayerState) => {
    setLayerState((prev) => ({ ...prev, [name]: state }))
  }

  const onSelectAll = () => {
    if (!cfg) return
    const next: Record<string, LayerState> = {}
    cfg.images.forEach((n) => {
      next[n] = registrations?.images?.[n]?.matrix ? 1.0 : 'ignore'
    })
    setLayerState(next)
  }

  const onIgnoreAll = () => {
    if (!cfg) return
    const next: Record<string, LayerState> = {}
    cfg.images.forEach((n) => {
      next[n] = 'ignore'
    })
    setLayerState(next)
  }

  const onRenderLayerStateChange = (name: string, state: LayerState) => {
    setRenderLayerState((prev) => ({ ...prev, [name]: state }))
  }

  const onSelectAllRenders = () => {
    const next: Record<string, LayerState> = {}
    renders.forEach((r) => {
      next[r.name] = 1.0
    })
    setRenderLayerState(next)
  }

  const onIgnoreAllRenders = () => {
    const next: Record<string, LayerState> = {}
    renders.forEach((r) => {
      next[r.name] = 'ignore'
    })
    setRenderLayerState(next)
  }

  const onOpenRenderOutput = (name: string) => {
    const entry = renders.find((r) => r.name === name)
    if (entry) window.open(entry.url, '_blank')
  }

  const openRenderDialog = () => {
    const rect = referenceRef.current?.getVisibleRect() ?? null
    setRenderCrop(rect)
    setRenderOpen(true)
  }

  const onQuickRender = () => {
    const rect = referenceRef.current?.getVisibleRect() ?? null
    if (!rect) return
    onRenderSubmit({
      output_basename: renderOpt.outputName,
      format: renderOpt.outputFormat,
      crop: rect,
      width: renderOpt.width,
      planches: planchesForRender,
      ref_image_opt: renderOpt.refImageOpt,
      mask_opt: renderOpt.maskOpt,
      color_norm_opt: renderOpt.colorNormOpt,
    })
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const isEditableTarget = !!target && (
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable
      )

      if (isEditableTarget) return

      if (event.key === 'Escape') {
        event.preventDefault()
        onSelectCurrent(null)
        return
      }

      if (
        event.key === 'Enter' &&
        !event.repeat &&
        !renderOpen &&
        !settingsOpen &&
        pendingAction === null
      ) {
        event.preventDefault()
        requireCleanBeforeAction(onQuickRender)
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    onSelectCurrent,
    onQuickRender,
    pendingAction,
    renderOpen,
    requireCleanBeforeAction,
    settingsOpen,
  ])

  const planchesForRender = useMemo(() => {
    if (!cfg) return []
    return cfg.images
      .filter((n) =>
        (!renderOpt.skipCurrentPlancheOpt || n !== current) &&
        layerState[n] && layerState[n] !== 'ignore')
      .map((n) => ({ name: n, opacity: layerState[n] as number }))
  }, [cfg, layerState, renderOpt.skipCurrentPlancheOpt, current])

  // Renders selected for display on the reference view: only those with a
  // sidecar (old renders may predate it -- see compose.py) and not ignored.
  const renderOverlays = useMemo(() => {
    return renders
      .filter((r) => r.meta && renderLayerState[r.name] !== 'ignore')
      .map((r) => ({
        name: r.name,
        url: r.url,
        meta: r.meta!,
        opacity: renderLayerState[r.name] === 0.5 ? 0.5 : 1.0,
      }))
  }, [renders, renderLayerState])

  const onRenderSubmit = async (params: ComposeParameters) => {
    setRenderOpen(false)
    setBusy(true)
    setStatus('Rendering, waiting for backend...')
    const start = performance.now()
    try {
      const r = await postCompose(params)
      setStatus(
        `Wrote ${r.output} (${r.width}x${r.height}, ${r.composed.length} composed, ${r.skipped.length} skipped) in ${formatElapsed(start)}`,
      )
      await refreshRenders()
    } catch (e: any) {
      setStatus(`render failed: ${e.message} (${formatElapsed(start)})`)
    } finally {
      setBusy(false)
    }
  }

  const currentPlanche: CurrentPlanche | undefined =
    current && targetMeta
      ? {
        name: current,
        imageUrl: imageUrl(current),
        meta: targetMeta,
        layerState: settings.showCurrentPlanche ? 0.5 : 'ignore',
        matrix3d: currentPlancheMatrix3d,
      }
      : undefined

  if (!cfg) {
    return (
      <div className="app">
        <StatusBar status={status || 'Loading config...'} isBusy={isBusy} />
      </div>
    )
  }

  return (
    <div className="app">
      <Header project={PROJECT ?? ''} onOpenSettings={() => setSettingsOpen(true)} />
      <div className="body">

        <Drawer
          /* Actions */
          isBusy={isBusy}
          onOpenRenderOutput={onOpenRenderOutput}
          /* Renders */
          renders={renders.map((r) => r.name)}
          renderLayerState={renderLayerState}
          onRenderLayerStateChange={onRenderLayerStateChange}
          onSelectAllRenders={onSelectAllRenders}
          onIgnoreAllRenders={onIgnoreAllRenders}
          /* planches */
          images={cfg.images}
          current={current}
          onSelectCurrent={onSelectCurrent}
          layerState={layerState}
          onLayerStateChange={onLayerStateChange}
          onRender={() => requireCleanBeforeAction(onQuickRender)}
          onOpenRenderOptions={() => requireCleanBeforeAction(openRenderDialog)}
          isDirty={isDirty}
          registrations={registrations}
          onUpdateRegistration={onUpdate}
          onSelectAll={onSelectAll}
          onIgnoreAll={onIgnoreAll}
          updateDisabled={!current}
        />

        <div className="panes">

          <div className="pane" style={{ display: settings.showLeftPane ? undefined : 'none' }}>
            {current && targetMeta ? (
              <ImageCanvas
                label={current}
                imageUrl={imageUrl(current)}
                meta={targetMeta}
                settings={settings}

                points={pointsTarget}
                onPointsChange={onPointsTargetChange}
                onPointDragEnd={onPointDragEnd}
              />
            ) : (
              <div className="pane-empty" />
            )}
          </div>

          <div className="pane">
            <ImageCanvas
              ref={referenceRef}
              label={`reference: ${cfg.reference}`}
              imageUrl={imageUrl(cfg.reference)}
              hidden={!settings.showReferenceImage}
              settings={settings}
              meta={cfg.reference_meta}

              points={pointsRef}
              onPointsChange={onPointsRefChange}
              onPointDragEnd={onPointDragEnd}

              renders={renderOverlays}
              currentPlanche={currentPlanche}
              registeredOutlines={registeredOutlines}
              onOutlineClick={onSelectCurrent}
            />
          </div>
        </div>
      </div>
      <StatusBar status={status} isBusy={isBusy} />

      <RenderDialog
        open={renderOpen}
        onClose={() => setRenderOpen(false)}
        data={renderOpt}
        onChange={setRenderOpt}
        crop={renderCrop}
        planches={planchesForRender}
        onRender={onRenderSubmit}
      />
      <UnsavedChangesDialog
        open={pendingAction !== null}
        onUpdateAndProceed={onConfirmUpdateAndProceed}
        onDiscardAndProceed={onConfirmDiscardAndProceed}
      />
      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        data={settings}
        onChange={setSettings}
      />
    </div>
  )
}
