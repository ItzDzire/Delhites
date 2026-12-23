export const port = Number(process.env.PORT || 3000)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid PORT')
const production = process.env.NODE_ENV === 'production' || !!process.env.RENDER
const explicit = process.env.APP_ORIGIN || process.env.RENDER_EXTERNAL_URL
if (production && !explicit) throw Error('Set APP_ORIGIN to your public HTTPS URL.')
const url = new URL(explicit || 'http://localhost:' + port)
if ((url.protocol !== 'https:' && (production || url.protocol !== 'http:' || !['localhost','127.0.0.1'].includes(url.hostname))) ||
    url.pathname !== '/' || url.search || url.hash || url.username || url.password)
  throw Error('Invalid APP_ORIGIN. Enter only the public HTTPS origin.')
export const siteOrigin = url.origin
export const secureAttribute = url.protocol === 'https:' ? '; Secure' : ''
