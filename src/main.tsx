import React, { Suspense, lazy } from 'react'
import ReactDOM from 'react-dom/client'
import './index.css'
import './lib/nativeAlert'
import { PemberitahuanHost } from './ui/presentations/Pemberitahuan'
import { pasangPlatform } from './ui/foundations/platform'
import { pasangPwa, perluGerbangPwa } from './lib/pwa'

pasangPlatform()
pasangPwa()

const App = lazy(() => import('./App'))
const ExamPortal = lazy(() => import('./rekrutmen/ExamPortal'))
const ApplyPortal = lazy(() => import('./rekrutmen/ApplyPortal'))
const BerkasPortal = lazy(() => import('./rekrutmen/BerkasPortal'))
// HP & tablet wajib membuka URBAN dari aplikasi terpasang (PWA) — portal tes/lamaran pelamar dikecualikan
const PasangAplikasi = lazy(() => import('./components/PasangAplikasi'))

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

function readApplyRouteFromUrl(): { active: boolean; posisi: string | null } {
  try {
    const params = new URLSearchParams(window.location.search)
    if (params.has('lamar') || params.has('daftar')) {
      const raw = (params.get('lamar') ?? params.get('daftar') ?? '').trim()
      return { active: true, posisi: raw || null }
    }
    const hashMatch = window.location.hash.match(/^#\/?(?:lamar|daftar)(?:\/([^/?#]+))?/i)
    if (hashMatch) {
      return { active: true, posisi: hashMatch[1] ? decodeURIComponent(hashMatch[1]).trim() : null }
    }
  } catch {
    /* abaikan */
  }
  return { active: false, posisi: null }
}

const examToken = readExamTokenFromUrl()
// R13: halaman unggah berkas pegawai baru (link WA / QR kontrak) — tanpa login & tanpa gerbang PWA
const berkasToken = (() => {
  try {
    return new URLSearchParams(window.location.search).get('berkas')?.trim() || null
  } catch {
    return null
  }
})()
const applyRoute = examToken ? { active: false, posisi: null } : readApplyRouteFromUrl()

const RootFallback = (
  <div className="min-h-screen flex items-center justify-center apple-canvas">
    <div className="w-9 h-9 border-[3px] border-tint border-t-transparent rounded-full animate-spin" />
  </div>
)

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Suspense fallback={RootFallback}>
      {berkasToken ? (
        <BerkasPortal token={berkasToken} />
      ) : examToken ? (
        <ExamPortal token={examToken} />
      ) : applyRoute.active ? (
        <ApplyPortal initialPosisi={applyRoute.posisi} />
      ) : perluGerbangPwa() ? (
        <PasangAplikasi />
      ) : (
        <App />
      )}
    </Suspense>
    <PemberitahuanHost />
  </React.StrictMode>,
)
