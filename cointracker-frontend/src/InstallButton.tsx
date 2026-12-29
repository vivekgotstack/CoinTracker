import { useEffect, useState, useSyncExternalStore } from 'react'
import { ChevronRight, CircleEllipsis, Copy, Download, Share, X } from 'lucide-react'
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
  if (state === 'apple-menu') return <AppleShare installer={installer} compact={compact} disabled={disabled}/>
  return <NativeInstall installer={installer} compact={compact} disabled={disabled} state={state}/>
}

function SafariPath() {
  return <span className="apple-install">
    <span>Safari <CircleEllipsis size={17} aria-label="More menu"/></span>
    <ChevronRight size={13} aria-hidden="true"/>
    <span><Share size={16} aria-hidden="true"/> Share</span>
    <ChevronRight size={13} aria-hidden="true"/>
    <span>Add to Home Screen</span>
  </span>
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

function AppleShare({ installer, compact, disabled }: ActionProps) {
  const [copy, setCopy] = useState(!installer.canShare)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  useEffect(() => {
    if (!status) return
    const timer = setTimeout(() => setStatus(''), 5000)
    return () => clearTimeout(timer)
  }, [status])

  async function share() {
    if (busy) return
    setBusy(true)
    setStatus('')
    try {
      if (copy) {
        await navigator.clipboard.writeText(installer.appUrl)
        setStatus('Link copied. Open it in Safari to add it to your Home Screen.')
      } else {
        await installer.shareLink()
      }
    } catch {
      setCopy(true)
      setStatus(copy ? installer.appUrl : 'Sharing is unavailable here. Copy the link and open it in Safari.')
    } finally {
      setBusy(false)
    }
  }

  return <>
    <button type="button" className="install" disabled={disabled || busy} onClick={share}>
      {copy ? <Copy size={17} aria-hidden="true"/> : <Share size={18} aria-hidden="true"/>}
      {copy ? 'Copy link' : compact ? 'Share' : 'Share CoinTracker'}
    </button>
    {!compact && <SafariPath/>}
    {status && <span className="toast" role="status">{status}</span>}
  </>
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
