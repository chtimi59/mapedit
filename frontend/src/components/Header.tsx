interface Props {
  project: string
  onOpenSettings: () => void
}

export default function Header({ project, onOpenSettings }: Props) {
  return (
    <div className="header">
      <button
        className="header-home-btn"
        onClick={() => {
          window.location.href = '/'
        }}
        title="Back to project list"
      >
        <span className="header-title">mapedit</span>
        <span className="header-path">-- {project}</span>
      </button>
      <button className="header-settings-btn" onClick={onOpenSettings} title="Settings">
        ⚙
      </button>
    </div>
  )
}
