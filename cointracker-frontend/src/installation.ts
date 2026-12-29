type InstallPrompt = Event & {
  prompt(): Promise<unknown>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export function createInstaller(browser: Window) {
  const nav = browser.navigator as Navigator & {
    standalone?: boolean
    install?: () => Promise<unknown>
  }
  const appMode = browser.matchMedia(
    '(display-mode: standalone), (display-mode: minimal-ui), (display-mode: window-controls-overlay)'
  )
  const listeners = new Set<() => void>()
  const appleMobile = nav.standalone === false || /iPhone|iPad|iPod/.test(nav.userAgent)
    || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1)
  // Share only the public address, without query parameters or ledger data.
  const appUrl = browser.location.origin + '/'
  let pending: InstallPrompt | undefined
  let installed = false
  let prompting = false
  let native = typeof nav.install === 'function'

  function getSnapshot() {
    if (!browser.isSecureContext || browser.top !== browser || installed || appMode.matches || nav.standalone) {
      return 'hidden'
    }
    if (prompting) return 'prompting'
    if (native || pending) return 'ready'
    return appleMobile ? 'apple-menu' : 'hidden'
  }

  function notify() {
    listeners.forEach(listener => listener())
  }

  function capture(event: Event) {
    if (installed || appMode.matches || nav.standalone || browser.top !== browser || !browser.isSecureContext) return
    const prompt = event as InstallPrompt
    if (typeof prompt.prompt !== 'function') return
    event.preventDefault()
    pending = prompt
    notify()
  }

  function complete() {
    installed = true
    pending = undefined
    notify()
  }

  // Capture eligibility before the session request finishes, even if no button is mounted.
  browser.addEventListener('beforeinstallprompt', capture)
  browser.addEventListener('appinstalled', complete)
  appMode.addEventListener('change', notify)

  async function request() {
    if (getSnapshot() !== 'ready') return
    prompting = true
    notify()
    try {
      // Both APIs need the original click. Never await anything before opening the prompt.
      if (native && nav.install) {
        await nav.install()
        complete()
      } else if (pending) {
        const prompt = pending
        pending = undefined // A deferred browser prompt is single-use, even on dismissal.
        await prompt.prompt()
        if ((await prompt.userChoice).outcome === 'accepted') complete()
      }
    } catch (error) {
      if (installed || (error instanceof Error && error.name === 'AbortError')) return
      // A browser may expose install() but reject it. Use a fresh click for the fallback.
      native = false
      throw error
    } finally {
      prompting = false
      notify()
    }
  }

  return {
    request,
    getSnapshot,
    appUrl,
    canShare: typeof nav.share === 'function',
    async shareLink() {
      try {
        await nav.share({ title: 'CoinTracker', url: appUrl })
      } catch (error) {
        if (!(error instanceof Error && error.name === 'AbortError')) throw error
      }
    },
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    dispose() {
      browser.removeEventListener('beforeinstallprompt', capture)
      browser.removeEventListener('appinstalled', complete)
      appMode.removeEventListener('change', notify)
      listeners.clear()
    },
  }
}
