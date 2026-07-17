import { useEffect, useState } from 'react'
import { getProjects } from '../api'

// Shown when the URL carries no project pathname (e.g. "http://host:5173/").
// Picking a project navigates to "/<project>", which App.tsx then reads via
// api.ts's PROJECT constant.
export default function ProjectPicker() {
  const [projects, setProjects] = useState<string[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    getProjects()
      .then(setProjects)
      .catch((e: any) => setError(e.message))
  }, [])

  const selectProject = (name: string) => {
    window.location.href = `/${name}`
  }

  return (
    <div className="project-picker">
      <h1>mapedit</h1>
      {error && <div className="project-picker-status">Error: {error}</div>}
      {!error && !projects && <div className="project-picker-status">Loading projects...</div>}
      {projects && projects.length === 0 && (
        <div className="project-picker-status">No project found.</div>
      )}
      {projects && projects.length > 0 && (
        <ul className="project-picker-list">
          {projects.map((name) => (
            <li key={name}>
              <button onClick={() => selectProject(name)}>{name}</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
