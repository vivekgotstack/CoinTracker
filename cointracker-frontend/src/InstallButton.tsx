import { useEffect, useState, useSyncExternalStore } from 'react'
import { CircleEllipsis, Download, Share, X } from 'lucide-react'
import { createInstaller } from './installation'

const installer = typeof window === 'undefined' ? undefined : createInstaller(window)
if (import.meta.hot && installer) import.meta.hot.dispose(installer.dispose)

const hidden = () => 'hidden' as const
const noSubscription = () => () => {}
function useInstallState() {
  return useSyncExternalStore(installer?.subscribe ?? noSubscription, installer?.getSnapshot ?? hidden, hidden)
}

export function InstallButton({ compact = false, disabled = false }) {
  const state = useInstallState()
  if (!installer) return null
  if (state === 'apple-menu') return compact ? null : <SafariPath/>
  return <NativeInstall installer={installer} compact={compact} disabled={disabled} state={state}/>
}

function SafariPath() {
  return <div className="apple-install">
    <span>In Safari&apos;s address bar menu <CircleEllipsis size={16} aria-label="More"/>, choose <Share size={16} aria-hidden="true"/> <b>Share</b> then <b>Add to Home Screen</b>.</span>
  </div>
}

export function SafariShortcut() {
  const [dismissed, setDismissed] = useState(false)
  const state = useInstallState()
  if (dismissed || state !== 'apple-menu') return null
  return <div className="safari-shortcut">
    <SafariPath/>
    <button type="button" className="icon" aria-label="Dismiss Home Screen shortcut"
      onClick={()=>setDismissed(true)}><X size={17}/></button>
  </div>
}

type ActionProps = {
  installer: ReturnType<typeof createInstaller>; compact: boolean; disabled: boolean
}

function NativeInstall({ installer, compact, disabled, state }: ActionProps & { state: ReturnType<typeof useInstallState> }) {
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!failed) return
    const timer = setTimeout(() => setFailed(false), 4000)
    return () => clearTimeout(timer)
  }, [failed])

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
