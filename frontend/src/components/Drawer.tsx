import { useEffect } from 'react'
import type { RegistrationStore } from '../api'
import type { LayerState } from '../types'

interface Props {
  images: string[]
  current: string | null
  isDirty: boolean
  onSelectCurrent: (name: string) => void
  layerState: Record<string, LayerState>
  onLayerStateChange: (name: string, state: LayerState) => void
  onRender: () => void
  onOpenRenderOptions: () => void
  onUpdateRegistration: () => void
  updateDisabled: boolean
  isBusy: boolean
  onSelectAll: () => void
  onIgnoreAll: () => void
  registrations: RegistrationStore | null
  // Past renders, listed the same way as planches -- but the dot controls
  // display opacity on the reference view, not inclusion in the next render.
  renders: string[]
  renderLayerState: Record<string, LayerState>
  onRenderLayerStateChange: (name: string, state: LayerState) => void
  onOpenRenderOutput: (name: string) => void
  onSelectAllRenders: () => void
  onIgnoreAllRenders: () => void
}

// off -> on -> half -> off ...
function nextLayerState(state: LayerState): LayerState {
  if (state === 'ignore') return 1.0
  if (state === 1.0) return 0.5
  return 'ignore'
}

interface LayerDotProps {
  state: LayerState
  onChange: (next: LayerState) => void
  disabled?: boolean
}

// A small opacity dot standing in for the render state, one click cycling
// 100% -> ignore -> 50% -> 100% ... The fill level *is* the composite
// opacity, so there's nothing to decode (full/empty/half). When the planche
// isn't registered yet, it's not clickable and shows a warning instead.
function LayerDot({ state, onChange, disabled = false }: LayerDotProps) {
  if (disabled) {
    return (
      <button type="button" className="layer-dot disabled" disabled title="Not registered yet -- can't be rendered">
        ⚠️
      </button>
    )
  }
  const stateClass = state === 1.0 ? 'full' : state === 0.5 ? 'half' : 'empty'
  const label = state === 'ignore' ? 'ignore' : state === 0.5 ? '50%' : '100%'
  return (
    <button
      type="button"
      className={`layer-dot ${stateClass}`}
      onClick={() => onChange(nextLayerState(state))}
      title={label}
    />
  )
}

export default function Drawer({
  images,
  current,
  isDirty,
  onSelectCurrent,
  layerState,
  onLayerStateChange,
  onRender,
  onOpenRenderOptions,
  onUpdateRegistration,
  updateDisabled,
  isBusy,
  onSelectAll,
  onIgnoreAll,
  registrations,
  renders,
  renderLayerState,
  onRenderLayerStateChange,
  onOpenRenderOutput,
  onSelectAllRenders,
  onIgnoreAllRenders,
}: Props) {
  // Up/Down selects the previous/next planche, unless a text field is focused.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
      if (images.length === 0) return
      // Don't steal arrow keys from fields that use them themselves (text
      // cursor, number spinner...); a focused button (e.g. a layer dot)
      // doesn't care about them.
      const tag = (document.activeElement?.tagName ?? '').toLowerCase()
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return
      e.preventDefault()
      const idx = current ? images.indexOf(current) : -1
      const delta = e.key === 'ArrowUp' ? -1 : 1
      const nextIdx = idx === -1 ? 0 : (idx + delta + images.length) % images.length
      onSelectCurrent(images[nextIdx])
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [images, current, onSelectCurrent])

  return (
    <div className="drawer">
      <div className="drawer-actions">
        <div className="render-buttons">
          <button onClick={onRender} disabled={isBusy}>
            Render
          </button>
          <button
            className="render-icon-btn"
            onClick={onOpenRenderOptions}
            disabled={isBusy}
            title="Render options"
          >
            ...
          </button>
        </div>
        <button onClick={onUpdateRegistration} disabled={isBusy || updateDisabled}>
          Update registration
        </button>
      </div>

      <div className="drawer-layer-header">
        <span>Rendering</span>
        <div className="drawer-layer-helpers">
          <button onClick={onSelectAllRenders} disabled={isBusy}>
            select all
          </button>
          <button onClick={onIgnoreAllRenders} disabled={isBusy}>
            ignore all
          </button>
        </div>
      </div>

      <div className="drawer-render-list">
        {renders.length === 0 && <div className="drawer-empty">empty</div>}
        {renders.map((name) => {
          const state = renderLayerState[name] ?? 'ignore'
          return (
            <div key={name} className="layer-row">
              <LayerDot state={state} onChange={(next) => onRenderLayerStateChange(name, next)} />
              <button className="layer-name" onClick={() => onOpenRenderOutput(name)}>
                {name}
              </button>
            </div>
          )
        })}
      </div>

      <div className="drawer-layer-header">
        <span>Planches</span>
        <div className="drawer-layer-helpers">
          <button onClick={onSelectAll} disabled={isBusy}>
            select all
          </button>
          <button onClick={onIgnoreAll} disabled={isBusy}>
            ignore all
          </button>
        </div>
      </div>

      <div className="drawer-layer-list">
        {images.map((name) => {
          const state = layerState[name] ?? 'ignore'
          const isActive = name === current
          const isRegistered = !!registrations?.images?.[name]?.matrix
          let rowClass = 'layer-row'
          if (isActive) rowClass += ' active'
          else if (!isRegistered) rowClass += ' unregistered'
          return (
            <div key={name} className={rowClass}>
              <LayerDot
                state={state}
                onChange={(next) => onLayerStateChange(name, next)}
                disabled={!isRegistered}
              />
              <button className="layer-name" onClick={() => onSelectCurrent(name)}>
                {name === current && isDirty ? `* ${name}` : name}
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}
