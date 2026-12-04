import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { bootstrapApprovedArticleSnapshot } from './lib/approvedArticleSnapshot'
import { bootstrapCorePageSnapshot } from './lib/corePageSnapshot'
import './index.css'

bootstrapApprovedArticleSnapshot()
bootstrapCorePageSnapshot()
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
