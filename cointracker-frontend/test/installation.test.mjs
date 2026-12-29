import assert from 'node:assert/strict'
import test from 'node:test'
import { createInstaller } from '../src/installation.ts'

function fixture(navigator = {}) {
  const browser = new EventTarget()
  const mode = Object.assign(new EventTarget(), { matches: false })
  const location = new URL('https://app.example.org/ledger?organization=secret#private')
  Object.assign(browser, { navigator, location, isSecureContext: true, top: browser, matchMedia: () => mode })
  return { browser, mode, installer: createInstaller(browser) }
}

test('a click immediately opens the native install prompt and ignores repeated clicks', async () => {
  let calls = 0
  const { installer } = fixture({ install: async () => { calls++ } })
  const first = installer.request()
  assert.equal(calls, 1)
  assert.equal(installer.getSnapshot(), 'prompting')
  await Promise.all([first, installer.request()])
  assert.equal(calls, 1)
  assert.equal(installer.getSnapshot(), 'hidden')
})

test('deferred prompts are single use and dismissing allows a fresh prompt', async () => {
  const { browser, installer } = fixture()
  assert.equal(installer.getSnapshot(), 'hidden')
  let calls = 0
  for (const outcome of ['dismissed', 'accepted']) {
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: async () => { calls++ }, userChoice: Promise.resolve({ outcome }),
    })
    browser.dispatchEvent(event)
    assert.equal(event.defaultPrevented, true)
    assert.equal(installer.getSnapshot(), 'ready')
    await installer.request()
    assert.equal(installer.getSnapshot(), 'hidden')
    await installer.request()
  }
  assert.equal(calls, 2)
})

test('Safari shows its menu location only in the browser, never a fake install button', () => {
  const { installer, mode, browser } = fixture({ standalone: false })
  assert.equal(installer.getSnapshot(), 'apple-menu')
  mode.matches = true
  assert.equal(installer.getSnapshot(), 'hidden')
  mode.matches = false
  browser.dispatchEvent(new Event('appinstalled'))
  assert.equal(installer.getSnapshot(), 'hidden')
  assert.equal(fixture({ standalone: true }).installer.getSnapshot(), 'hidden')
})

test('iPhone installation never opens the link sharing sheet, even inside Safari', async () => {
  let calls = 0
  for (const nav of [
    {userAgent: 'Mozilla/5.0 (iPhone) Version/26.0 Mobile Safari/604.1', standalone: false},
    {userAgent: 'iPhone'},
    {platform: 'MacIntel', maxTouchPoints: 5},
  ]) {
    const { installer } = fixture({...nav, share: async () => { calls++ }})
    assert.equal(installer.getSnapshot(), 'apple-menu')
    assert.equal('shareLink' in installer, false)
    await installer.request()
    assert.equal(calls, 0)
  }
})

test('a real browser install prompt takes priority over Safari hints', async () => {
  let calls = 0
  const { installer } = fixture({ standalone: false, install: async () => { calls++ } })
  assert.equal(installer.getSnapshot(), 'ready')
  await installer.request()
  assert.equal(calls, 1)
  assert.equal(installer.getSnapshot(), 'hidden')
})
