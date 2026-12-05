import React, { Suspense, lazy } from 'react'
import ReactDOM from 'react-dom/client'
import './index.css'
import './lib/nativeAlert'
import { PemberitahuanHost } from './ui/presentations/Pemberitahuan'
import { pasangPlatform } from './ui/foundations/platform'

pasangPlatform()

const App = lazy(() => import('./App'))
const ExamPortal = lazy(() => import('./rekrutmen/ExamPortal'))

function readExamTokenFromUrl(): string | null {
  try {
    const params = new URLSearchParams(window.location.search)
    const fromQuery = params.get('tes')?.trim()
    if (fromQuery) return fromQuery
    const hashMatch = window.location.hash.match(/^#\/?tes\/([^/?#]+)/i)
    if (hashMatch?.[1]) return decodeURIComponent(hashMatch[1]).trim()
  } catch {
    /* abaikan */
  }
  return null
}

const examToken = readExamTokenFromUrl()

const RootFallback = (
  <div className="min-h-screen flex items-center justify-center apple-canvas">
    <div className="w-9 h-9 border-[3px] border-tint border-t-transparent rounded-full animate-spin" />
  </div>
)

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Suspense fallback={RootFallback}>
      {examToken ? <ExamPortal token={examToken} /> : <App />}
    </Suspense>
    <PemberitahuanHost />
  </React.StrictMode>,
)
