import { useEffect, useState, useSyncExternalStore } from 'react'
import { Download, Share } from 'lucide-react'
import { createInstaller } from './installation'

const installer = typeof window === 'undefined' ? undefined : createInstaller(window)
if (import.meta.hot && installer) import.meta.hot.dispose(installer.dispose)

export function InstallButton({ compact = false, disabled = false }) {
  return installer ? <NativeInstall installer={installer} compact={compact} disabled={disabled}/> : null
}

function NativeInstall({ installer, compact, disabled }: {
  installer: ReturnType<typeof createInstaller>; compact: boolean; disabled: boolean
}) {
  const state = useSyncExternalStore(installer.subscribe, installer.getSnapshot, () => 'hidden')
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!failed) return
    const timer = setTimeout(() => setFailed(false), 4000)
    return () => clearTimeout(timer)
  }, [failed])

  if (state === 'apple-menu') return compact ? null : <small className="apple-install">
    <Share size={16} aria-hidden="true"/> Safari Share → Add to Home Screen
  </small>

  return <>
    {state !== 'hidden' && <button type="button" className="install" disabled={disabled || state === 'prompting'}
      onClick={() => {
        setFailed(false)
        void installer.request().catch(() => setFailed(true))
      }}>
      <Download size={17} aria-hidden="true"/>{compact ? 'Install' : 'Add to Home Screen'}
    </button>}
    {failed && <span className="toast" role="alert">Couldn’t open the install prompt. Try reloading the page.</span>}
  </>
}
