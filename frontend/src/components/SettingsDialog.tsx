import { useEffect } from 'react'
import type { Settings } from '../types'

interface Props {
  open: boolean
  onClose: () => void
  onChange: (v: Settings) => void
  data: Settings
}

export default function SettingsDialog({
  open,
  onClose,
  onChange,
  data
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

  return (
    <div className="dialog-backdrop">
      <div className="dialog">
        <h2>Settings</h2>

        <label className="dialog-field">
          <span>Handlers count</span>
          <select
            value={data.handlersCount}
            onChange={(e) => onChange({ ...data, handlersCount: Number.parseInt(e.target.value) || 0 })}
          >
            <option value="4">4 - Homographic</option>
            <option value="2">2 - Similarity</option>
            <option value="1">1 - Translation</option>
          </select>
        </label>

        <label className="dialog-checkbox">
          <input
            type="checkbox"
            checked={data.autoRegister}
            onChange={(e) => onChange({ ...data, autoRegister: e.target.checked })}
          />
          <span>
            Update registration automatically
          </span>
        </label>

        <label className="dialog-checkbox">
          <input
            type="checkbox"
            checked={data.showLeftPane}
            onChange={(e) => onChange({ ...data, showLeftPane: e.target.checked })}
          />
          <span>Show Left panel</span>
        </label>

        <label className="dialog-checkbox">
          <input
            type="checkbox"
            checked={data.showReferenceImage}
            onChange={(e) => onChange({ ...data, showReferenceImage: e.target.checked })}
          />
          <span>Show Reference Image (layer 0)</span>
        </label>

        <label className="dialog-checkbox">
          <input
            type="checkbox"
            checked={data.showRenders}
            onChange={(e) => onChange({ ...data, showRenders: e.target.checked })}
          />
          <span>Show rendering images (layer 1)</span>
        </label>

        <label className="dialog-checkbox">
          <input
            type="checkbox"
            checked={data.showCurrentPlanche}
            onChange={(e) => onChange({ ...data, showCurrentPlanche: e.target.checked })}
          />
          <span>Show current planche in live (layer 2)</span>
        </label>

        <label className="dialog-checkbox">
          <input
            type="checkbox"
            checked={data.showDbgOutline}
            onChange={(e) => onChange({ ...data, showDbgOutline: e.target.checked })}
          />
          <span>Show image outline for debug (layer 3)</span>
        </label>

        <label className="dialog-checkbox">
          <input
            type="checkbox"
            checked={data.showRegisteredOutlines}
            onChange={(e) => onChange({ ...data, showRegisteredOutlines: e.target.checked })}
          />
          <span>Show outlines (layer 4)</span>
        </label>

        <div className="dialog-actions">
          <button type="button" autoFocus onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
