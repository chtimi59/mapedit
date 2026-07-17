import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import ProjectPicker from './components/ProjectPicker'
import { PROJECT } from './api'
import './styles.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {PROJECT ? <App /> : <ProjectPicker />}
  </React.StrictMode>,
)
