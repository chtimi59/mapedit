import type { ImageMeta, ComposeOutputFormat, PlancheParam } from './api'

export type Pt = [number, number]

// A render selected for display on the reference view (see Drawer's
// "Rendering" list), resolved down to what ImageCanvas needs to draw it.
export interface RenderOverlay {
  name: string
  url: string
  meta: ImageMeta
  opacity: number
}

// Current Planche selected
export interface CurrentPlanche {
  name: string
  imageUrl: string
  meta: ImageMeta
  layerState: LayerState
  matrix3d: string
}

// One registered planche's control points and alpha outline, both already
// projected into the reference frame -- for overlay on the reference view.
export interface RegisteredOutline {
  name: string
  points: Pt[]
  outline: Pt[]
}

export const POINT_COLORS = ['#ff4444', '#44dd44', '#4488ff', '#ffd024'] as const

/** Per-planche state in the layer list: not composed, or composed at an opacity. */
export type LayerState = 'ignore' | 0.5 | 1.0

export interface Settings {
  handlersCount: number
  autoRegister: boolean
  showLeftPane: boolean
  // layers
  showReferenceImage: boolean
  showRenders: boolean
  showCurrentPlanche: boolean
  showDbgOutline: boolean
  showRegisteredOutlines: boolean
}

export interface RenderOption {
  outputName: string
  outputFormat: ComposeOutputFormat
  width: number
  refImageOpt: boolean
  maskOpt: boolean
  colorNormOpt: boolean
  skipCurrentPlancheOpt: boolean
}
