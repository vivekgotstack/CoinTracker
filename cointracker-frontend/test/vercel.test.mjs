import assert from 'node:assert/strict'
import test from 'node:test'

async function load(origin) {
  if (origin === undefined) delete process.env.COINTRACKER_API_ORIGIN
  else process.env.COINTRACKER_API_ORIGIN = origin
  return (await import('../vercel.ts?case=' + encodeURIComponent(origin))).config
}

test('only API requests are forwarded and private responses stay uncached', async () => {
  const config = await load('https://api.example.com/')
  assert.deepEqual(config.rewrites, [{source:'/api/:path*', destination:'https://api.example.com/api/:path*'}])
  const api = config.headers.find(rule => rule.source === '/api/:path*')
  assert.ok(api.headers.some(h => h.key === 'Cache-Control' && h.value.includes('no-store')))
})

test('reject missing, insecure, credentialed and path-based API origins', async () => {
  for (const origin of [undefined, 'http://api.example.com', 'https://a:b@api.example.com',
    'https://api.example.com/api', 'https://api.example.com/?x=1', 'https://api.example.com/#test']) {
    await assert.rejects(load(origin), /COINTRACKER_API_ORIGIN/)
  }
})
