import type { Pt } from './types'

// === Backend API Types ===

// A past render's placement in the reference frame: it covers the rectangle
// [x, x+width] x [y, y+height] of reference-original pixels, and was
// rasterized at `scale` canvas-px-per-reference-px. See compose.py's sidecar
// JSON written next to each render (e.g. "render.jpg" -> "render.json").
export interface ImageMeta {
  x: number
  y: number
  width: number
  height: number
  scale: number
  outline: Pt[]
}

export interface AppConfig {
  reference: string
  images: string[]
  reference_meta: ImageMeta
}

// "Registration" = image registration: the geometric alignment of an image
// onto the reference frame (control points + resulting homography matrix).
// Not user/account registration. See README.md "Terminology".
export interface RegistrationEntry {
  points_ref: Pt[]
  points_target: Pt[]
  matrix: number[]
  outline?: Pt[]
}

export interface RegistrationStore {
  images: Record<string, RegistrationEntry>
}

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface PlancheParam {
  name: string
  opacity: number
}

export type ComposeOutputFormat = 'PNG-RGBA' | 'JPEG'

export interface ComposeParameters {
  output_basename: string
  format: ComposeOutputFormat
  crop: Rect
  width: number
  planches: PlancheParam[]
  ref_image_opt: boolean
  mask_opt: boolean
  color_norm_opt: boolean
}

// === End Backend API Types ===

// The project is the URL's pathname, e.g. "/cadastre_1938" -> "cadastre_1938".
// null means no project was picked yet -- see ProjectPicker.
function projectFromPath(): string | null {
  const path = window.location.pathname
  const trimmed = path.startsWith('/') ? path.slice(1) : path
  const clean = trimmed.endsWith('/') ? trimmed.slice(0, -1) : trimmed
  return clean.length > 0 ? clean : null
}

export const PROJECT = projectFromPath()

export async function getProjects(): Promise<string[]> {
  const r = await fetch('/api/projects')
  if (!r.ok) throw new Error(`projects: ${r.status}`)
  const data = await r.json()
  return data.projects
}

export async function getConfig(): Promise<AppConfig> {
  const r = await fetch(`/api/projects/${PROJECT}`)
  if (!r.ok) throw new Error(`config: ${r.status}`)
  return r.json()
}

export async function getRegistrations(): Promise<RegistrationStore> {
  const r = await fetch(`/api/registration/${PROJECT}?with_outline=1`)
  if (!r.ok) throw new Error(`registration: ${r.status}`)
  return r.json()
}

export async function getImageMeta(name: string): Promise<ImageMeta> {
  const r = await fetch(`/api/image/${PROJECT}/${encodeURIComponent(name)}/meta`)
  if (!r.ok) throw new Error(`meta(${name}): ${r.status}`)
  return r.json()
}

export function imageUrl(name: string): string {
  return `/api/image/${PROJECT}/${encodeURIComponent(name)}`
}

export interface RegistrationUpdate {
    points_ref: Pt[],
    points_target: Pt[],
    points_count: number,
    matrix: number[] | null
}

export async function postRegistration(name: string, data: RegistrationUpdate): Promise<{ name: string; matrix: number[] }> {
  const r = await fetch(`/api/registration/${PROJECT}/${encodeURIComponent(name)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
  if (!r.ok) throw new Error(`homography: ${r.status} ${await r.text()}`)
  return r.json()
}

// no-store: a render can be overwritten in place (same output name, new
// pixels/metadata) by a later compose, so a cached list/meta would go stale.
export async function getComposeOutputs(): Promise<string[]> {
  const r = await fetch(`/api/compose/${PROJECT}`, { cache: 'no-store' })
  if (!r.ok) throw new Error(`outputs: ${r.status}`)
  const data = await r.json()
  return data.outputs
}

export function composeOutputUrl(name: string): string {
  return `/api/compose/${PROJECT}/${encodeURIComponent(name)}`
}

// null if this render predates the metadata sidecar (see compose.py).
export async function getComposeOutputMeta(name: string): Promise<ImageMeta | null> {
  const r = await fetch(`/api/compose/${PROJECT}/${encodeURIComponent(name)}/meta`, {
    cache: 'no-store',
  })
  if (r.status === 404) return null
  if (!r.ok) throw new Error(`render meta(${name}): ${r.status}`)
  return r.json()
}

export async function postCompose(params: ComposeParameters): Promise<{
  output: string
  width: number
  height: number
  composed: string[]
  skipped: string[]
}> {
  const r = await fetch(`/api/compose/${PROJECT}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  })
  if (!r.ok) throw new Error(`compose: ${r.status} ${await r.text()}`)
  return r.json()
}
