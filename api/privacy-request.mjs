import { createHmac, randomBytes } from 'node:crypto'
import { isIP } from 'node:net'

// Keep these choices and bounds aligned with src/lib/privacyRequest.ts and the form.
const REQUEST_TYPES = new Set([
  'do_not_sell_or_share',
  'targeted_advertising_opt_out',
  'enrichment_or_direct_mail_opt_out',
  'access_or_know',
  'correct',
  'delete',
  'appeal',
  'other',
])
const ADVERTISING_TYPES = new Set(['do_not_sell_or_share', 'targeted_advertising_opt_out'])
const TEXT_LIMITS = {
  firstName: 100,
  lastName: 100,
  email: 254,
  phone: 40,
  mailingAddress: 300,
  stateOfResidence: 100,
  additionalInformation: 2000,
  agentName: 200,
  agentEmail: 254,
  agentPhone: 40,
  priorRequestReference: 200,
  website: 200,
}
const ALLOWED_FIELDS = new Set([
  ...Object.keys(TEXT_LIMITS), 'requestTypes', 'browserAdvertisingOnly', 'authorizedAgent',
  'acknowledgment', 'formStartedAt',
])
// HTML's email-input shape, rather than a narrower dot-in-domain requirement.
const EMAIL = /^[a-zA-Z0-9.!#$%&'*+\/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/
const JSON_CONTENT_TYPE = /^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8")\s*)?$/i
const MAX_BODY_BYTES = 16 * 1024
const MAX_PROVIDER_BYTES = 32 * 1024
const MIN_FORM_TIME_MS = 1500
const UPSTREAM_TIMEOUT_MS = 8000
const RATE_WINDOW_MS = 10 * 60 * 1000
const RATE_MAX = 5
const RATE_KEYS_MAX = 2048

// This is only a best-effort per-instance brake, not a distributed rate limit.
// Hash the IP with a per-process key rather than retaining the address itself.
const rateKey = randomBytes(32)
const attempts = new Map()

export function resetPrivacyRequestRateLimits() {
  attempts.clear()
}

function isAllowedOrigin(origin) {
  if (typeof origin !== 'string') return false
  const allowed = new Set([
    'https://ringsociety.com',
    'https://www.ringsociety.com',
    'https://ringsociety-web.vercel.app',
  ])
  // Vercel supplies these deployment names; never infer allowed hosts from request headers.
  for (const name of [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL]) {
    if (typeof name === 'string' && /^[a-z0-9]+(?:[a-z0-9-]*[a-z0-9])?\.vercel\.app$/i.test(name)) {
      allowed.add(`https://${name.toLowerCase()}`)
    }
  }
  if (allowed.has(origin)) return true
  if (process.env.NODE_ENV !== 'production') {
    return /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d{1,5})?$/.test(origin)
  }
  return false
}

function isRateLimited(req, now) {
  // Vercel overwrites x-forwarded-for by default; non-Vercel deployments must not
  // trust an arbitrary forwarded header without a correctly configured proxy.
  const forwarded = process.env.VERCEL ? req.headers?.['x-forwarded-for'] : undefined
  const candidate = typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : req.socket?.remoteAddress
  const ip = typeof candidate === 'string' && isIP(candidate) ? candidate : 'unknown'
  const key = createHmac('sha256', rateKey).update(ip).digest('hex')
  for (const [existingKey, entry] of attempts) {
    if (entry.resetAt <= now) attempts.delete(existingKey)
  }
  let entry = attempts.get(key)
  if (!entry) {
    // Refuse new keys rather than growing the map without bound during an attack.
    if (attempts.size >= RATE_KEYS_MAX) return true
    entry = { count: 0, resetAt: now + RATE_WINDOW_MS }
    attempts.set(key, entry)
  }
  entry.count += 1
  return entry.count > RATE_MAX
}

function validEndpoint(value) {
  // The literal syntax also excludes credentials, ports, query strings, fragments,
  // encoded path separators, redirects and URL-normalization surprises.
  return typeof value === 'string' && /^https:\/\/formspree\.io\/f\/[a-zA-Z0-9_-]{1,128}$/.test(value)
}

function parsePayload(body, now) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null
  if (Object.keys(body).some((key) => !ALLOWED_FIELDS.has(key))) return null
  if (!Array.isArray(body.requestTypes) || !body.requestTypes.length || body.requestTypes.length > REQUEST_TYPES.size) return null
  if (body.requestTypes.some((type) => typeof type !== 'string' || !REQUEST_TYPES.has(type))) return null
  if (new Set(body.requestTypes).size !== body.requestTypes.length) return null
  if (typeof body.browserAdvertisingOnly !== 'boolean' || typeof body.authorizedAgent !== 'boolean' || body.acknowledgment !== true) return null
  if (body.browserAdvertisingOnly && !body.requestTypes.every((type) => ADVERTISING_TYPES.has(type))) return null
  if (!Number.isSafeInteger(body.formStartedAt) || body.formStartedAt <= 0 || now - body.formStartedAt < MIN_FORM_TIME_MS) return null

  const fields = {}
  for (const [key, limit] of Object.entries(TEXT_LIMITS)) {
    const value = body[key]
    if (value === undefined && key !== 'stateOfResidence' && key !== 'website') continue
    if (typeof value !== 'string' || value.length > limit) return null
    // Preserve normal line breaks only where the form supplies a textarea.
    const forbidden = key === 'mailingAddress' || key === 'additionalInformation'
      ? /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/
      : /[\u0000-\u001f\u007f]/
    if (forbidden.test(value)) return null
    const trimmed = value.trim()
    if (trimmed) fields[key] = trimmed
  }
  if (fields.website) return null
  delete fields.website
  if (!fields.stateOfResidence || (!fields.email && !fields.phone)) return null
  if ((!body.browserAdvertisingOnly || body.authorizedAgent) && (!fields.firstName || !fields.lastName)) return null
  if ((fields.email && !EMAIL.test(fields.email)) || (fields.agentEmail && !EMAIL.test(fields.agentEmail))) return null
  if (body.authorizedAgent) {
    if (!fields.agentName || (!fields.agentEmail && !fields.agentPhone)) return null
  } else if (fields.agentName || fields.agentEmail || fields.agentPhone) return null
  if (body.requestTypes.includes('appeal')) {
    if (!fields.priorRequestReference) return null
  } else if (fields.priorRequestReference) return null

  // Only explicit allowlisted fields go to Formspree. In particular, neither the
  // honeypot nor the client timestamp is forwarded as submission data.
  return {
    requestTypes: body.requestTypes,
    browserAdvertisingOnly: body.browserAdvertisingOnly,
    ...fields,
    authorizedAgent: body.authorizedAgent,
    acknowledgment: true,
  }
}

async function readLimitedJson(response, signal) {
  const length = response.headers.get('content-length')
  if (length && (!/^\d+$/.test(length) || Number(length) > MAX_PROVIDER_BYTES)) {
    response.body?.cancel().catch(() => {})
    throw new Error('invalid response size')
  }
  if (!response.body) throw new Error('empty response')
  const reader = response.body.getReader()
  const cancel = () => { reader.cancel().catch(() => {}) }
  signal.addEventListener('abort', cancel, { once: true })
  if (signal.aborted) cancel()
  const chunks = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_PROVIDER_BYTES) throw new Error('response too large')
      chunks.push(value)
    }
  } finally {
    // Cancellation is best effort and must not extend the request timeout.
    signal.removeEventListener('abort', cancel)
    cancel()
  }
  return JSON.parse(Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString('utf8'))
}

async function sendToFormspree(endpoint, payload) {
  const controller = new AbortController()
  let timer
  try {
    const operation = (async () => {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', Referer: 'https://ringsociety.com/privacy-request' },
        body: JSON.stringify(payload),
        redirect: 'error',
        signal: controller.signal,
      })
      if (!response.ok || !JSON_CONTENT_TYPE.test(response.headers.get('content-type') ?? '')) {
        response.body?.cancel().catch(() => {})
        return false
      }
      const data = await readLimitedJson(response, controller.signal)
      // Formspree's official SDK recognizes {next: string} as success and checks
      // errors first. Never follow or expose next; it may contain a redirect URL.
      return !!data && typeof data === 'object' && !Array.isArray(data)
        && typeof data.next === 'string' && data.next.length > 0
        && !('error' in data) && !('errors' in data)
        && !('stripe' in data) && !('resubmitKey' in data)
        && (!('ok' in data) || data.ok === true)
        && (!('success' in data) || data.success === true)
        && !(typeof data.status === 'string' && /^(?:error|failed|failure)$/i.test(data.status))
    })()
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        controller.abort()
        reject(new Error('upstream timeout'))
      }, UPSTREAM_TIMEOUT_MS)
    })
    return await Promise.race([operation, timeout])
  } finally {
    clearTimeout(timer)
  }
}

export default async function privacyRequest(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0')
  res.setHeader('Pragma', 'no-cache')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed.' })
  }
  if (!isAllowedOrigin(req.headers?.origin)) return res.status(403).json({ error: 'We could not verify this submission.' })
  if (!JSON_CONTENT_TYPE.test(req.headers?.['content-type'] ?? '')) return res.status(415).json({ error: 'This form requires a JSON request.' })
  if (typeof req.url === 'string' && req.url.includes('?')) return res.status(400).json({ error: 'Request parameters are not accepted.' })
  if (isRateLimited(req, Date.now())) {
    res.setHeader('Retry-After', String(RATE_WINDOW_MS / 1000))
    return res.status(429).json({ error: 'Too many attempts. Please wait and try again or see Privacy Choices.' })
  }
  const length = req.headers?.['content-length']
  if (length !== undefined && (typeof length !== 'string' || !/^\d+$/.test(length) || Number(length) > MAX_BODY_BYTES)) {
    return res.status(413).json({ error: 'Request is too large.' })
  }
  let body
  try {
    // Vercel's JSON body getter can throw for malformed input.
    body = req.body
    if (Buffer.byteLength(JSON.stringify(body) ?? '', 'utf8') > MAX_BODY_BYTES) return res.status(413).json({ error: 'Request is too large.' })
  } catch {
    return res.status(400).json({ error: 'Invalid request.' })
  }
  const payload = parsePayload(body, Date.now())
  if (!payload) return res.status(400).json({ error: 'Please review the privacy request and try again.' })
  const endpoint = process.env.FORMSPREE_PRIVACY_ENDPOINT
  if (!validEndpoint(endpoint)) return res.status(503).json({ error: 'The privacy request form is unavailable. Please see Privacy Choices for another way to contact us.' })

  try {
    if (await sendToFormspree(endpoint, payload)) return res.status(200).json({ ok: true })
  } catch {
    // A network error or timeout can happen after Formspree receives the request.
    // Never log the exception, provider response, endpoint, or request contents.
  }
  return res.status(502).json({ error: 'We could not confirm whether your privacy request was received. Please see Privacy Choices before trying again; a repeat may create a duplicate.' })
}
