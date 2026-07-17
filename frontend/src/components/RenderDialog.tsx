import { useEffect } from 'react'
import type { ComposeParameters, ComposeOutputFormat, PlancheParam, Rect } from '../api'
import type { RenderOption } from '../types'

interface Props {
  open: boolean
  onClose: () => void
  onChange: (v: RenderOption) => void
  data: RenderOption
  crop: Rect | null
  planches: PlancheParam[]
  onRender: (params: ComposeParameters) => void
}

export default function RenderDialog({
  open,
  onClose,
  onChange,
  data,
  crop,
  planches,
  onRender,
}: Props) {

  useEffect(() => {
    if (!open) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [open, onClose])

  if (!open) return null

  const handleRender = () => {
    if (!crop) return
    onRender({
      output_basename: data.outputName,
      format: data.outputFormat,
      crop: crop,
      width: data.width,
      planches,
      ref_image_opt: data.refImageOpt,
      mask_opt: data.maskOpt,
      color_norm_opt: data.colorNormOpt,
    })
  }

  return (
    <div className="dialog-backdrop">
      <form
        className="dialog"
        onSubmit={(e) => {
          e.preventDefault()
          handleRender()
        }}
      >
        <h2>Render</h2>

        <label className="dialog-field">
          <span>Output name</span>
          <input
            type="text"
            value={data.outputName}
            onChange={(e) => onChange({ ...data, outputName: e.target.value })}
          />
        </label>

        <label className="dialog-field">
          <span>Format</span>
          <select
            value={data.outputFormat}
            onChange={(e) => onChange({ ...data, outputFormat: e.target.value as ComposeOutputFormat })}
          >
            <option value="JPEG">JPEG</option>
            <option value="PNG-RGBA">PNG-RGBA</option>
          </select>
        </label>

        <label className="dialog-field">
          <span>Width</span>
          <input
            type="number"
            value={data.width}
            onChange={(e) => onChange({ ...data, width: Number.parseFloat(e.target.value) || 0 })}
          />
        </label>

        <div className="dialog-info">{planches.length} images will be composed</div>

        <label className="dialog-checkbox">
          <input
            type="checkbox"
            checked={data.refImageOpt}
            onChange={(e) => onChange({ ...data, refImageOpt: e.target.checked })}
          />
          <span>Draw the reference image in the background</span>
        </label>

        <label className="dialog-checkbox">
          <input type="checkbox" checked={data.maskOpt}
            onChange={(e) => onChange({ ...data, maskOpt: e.target.checked })}
          />
          <span>Clamp source alpha to opaque/transparent</span>
        </label>

        <label className="dialog-checkbox">
          <input
            type="checkbox"
            checked={data.colorNormOpt}
            onChange={(e) => onChange({ ...data, colorNormOpt: e.target.checked })}
          />
          <span>Normalize planche colors</span>
        </label>

        <label className="dialog-checkbox">
          <input
            type="checkbox"
            checked={data.skipCurrentPlancheOpt}
            onChange={(e) => onChange({ ...data, skipCurrentPlancheOpt: e.target.checked })}
          />
          <span>Do not render current selected planche</span>
        </label>

        <div className="dialog-actions">
          <button type="submit" autoFocus disabled={!crop}>
            Render
          </button>
          <button type="button" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </div>
  )
}
