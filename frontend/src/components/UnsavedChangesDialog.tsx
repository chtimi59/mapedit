import { useEffect } from 'react'

interface Props {
  open: boolean
  onUpdateAndProceed: () => void
  onDiscardAndProceed: () => void
}

export default function UnsavedChangesDialog({ open, onUpdateAndProceed, onDiscardAndProceed }: Props) {
  useEffect(() => {
    if (!open) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onDiscardAndProceed()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [open, onDiscardAndProceed])

  if (!open) return null

  return (
    <div className="dialog-backdrop">
      <form
        className="dialog"
        onSubmit={(e) => {
          e.preventDefault()
          onUpdateAndProceed()
        }}
      >
        <h2>Unsaved changes</h2>
        <div className="dialog-info">
          This planche's registration points changed but haven't been saved.
        </div>
        <div className="dialog-actions">
          <button type="submit" autoFocus>
            Update registration
          </button>
          <button type="button" onClick={onDiscardAndProceed}>
            Discard changes
          </button>
        </div>
      </form>
    </div>
  )
}
