// Evaluated at deploy time. The browser always uses the same-origin /api path.
const value = process.env.COINTRACKER_API_ORIGIN?.trim()
if (!value) throw new Error('Set COINTRACKER_API_ORIGIN to your HTTPS backend origin in Vercel.')
const api = new URL(value)
if (api.protocol !== 'https:' || api.username || api.password || api.pathname !== '/' || api.search || api.hash) {
  throw new Error('COINTRACKER_API_ORIGIN must be an HTTPS origin without credentials, a path or a query.')
}

export const config = {
  framework: 'vite',
  rewrites: [
  {
    source: '/api/:path*',
    destination: 'https://cointracker-api.stackorcs.com/api/:path*',
  },
],
  headers: [
    {
      source: '/(.*)',
      headers: [
        { key: 'Content-Security-Policy', value: "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'" },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'same-origin' },
      ],
    },
    {
      source: '/CoinTracker.mobileconfig',
      headers: [
        { key: 'Content-Type', value: 'application/x-apple-aspen-config' },
        { key: 'Cache-Control', value: 'no-store' },
      ],
    },
    { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }] },
    { source: '/api/:path*', headers: [{ key: 'Cache-Control', value: 'private, no-store' }] },
  ],
}
