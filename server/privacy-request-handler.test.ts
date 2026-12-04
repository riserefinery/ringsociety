import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import privacyRequest, { resetPrivacyRequestRateLimits } from '../api/privacy-request.mjs'

const endpoint = 'https://formspree.io/f/exampleForm123'
const secretEndpoint = 'https://formspree.io/f/secretEndpoint123'
const validBody = () => ({
  requestTypes: ['delete'],
  browserAdvertisingOnly: false,
  firstName: 'Ada',
  lastName: 'Lovelace',
  email: 'ada@example.test',
  stateOfResidence: 'California',
  authorizedAgent: false,
  acknowledgment: true,
  website: '',
  formStartedAt: Date.now() - 5000,
})
const request = (body: unknown = validBody(), overrides: Record<string, unknown> = {}) => ({
  method: 'POST',
  url: '/api/privacy-request',
  headers: { origin: 'https://ringsociety.com', 'content-type': 'application/json' },
  socket: { remoteAddress: '203.0.113.10' },
  body,
  ...overrides,
})
type Captured = {
  statusCode: number
  headers: Record<string, string>
  body: any
  setHeader: (key: string, value: string) => void
  status: (code: number) => Captured
  json: (body: unknown) => Captured
}
function response(): Captured {
  return {
    statusCode: 0,
    headers: {},
    body: undefined,
    setHeader(key, value) { this.headers[key.toLowerCase()] = value },
    status(code) { this.statusCode = code; return this },
    json(body) { this.body = body; return this },
  }
}
const success = () => new Response(JSON.stringify({ next: 'https://formspree.io/thanks' }), {
  status: 200, headers: { 'content-type': 'application/json; charset=utf-8' },
})
const snapshotEnv = { ...process.env }

beforeEach(() => {
  process.env.FORMSPREE_PRIVACY_ENDPOINT = endpoint
  process.env.NODE_ENV = 'test'
  delete process.env.VERCEL
  delete process.env.VERCEL_URL
  delete process.env.VERCEL_BRANCH_URL
  resetPrivacyRequestRateLimits()
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  process.env = { ...snapshotEnv }
  resetPrivacyRequestRateLimits()
})

async function submit(body: unknown = validBody(), overrides: Record<string, unknown> = {}) {
  const res = response()
  await privacyRequest(request(body, overrides), res)
  expect(res.headers['cache-control']).toContain('no-store')
  expect(res.headers['x-content-type-options']).toBe('nosniff')
  return res
}

describe('privacy request handler: isolated Formspree transport', () => {
  it('forwards only validated fields to the configured endpoint and confirms the SDK success shape', async () => {
    process.env.N8N_LEAD_WEBHOOK_URL = 'https://n8n.example.test/secret'
    process.env.GHL_API_KEY = 'ghl-secret'
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(success())
    const payload = {
      ...validBody(), requestTypes: ['access_or_know', 'appeal'], firstName: '  Ada ',
      phone: '555-0100', mailingAddress: '123 Example St\nUnit 2',
      additionalInformation: 'Please review.', authorizedAgent: true, agentName: 'Agent',
      agentEmail: 'agent@example.test', priorRequestReference: '2026-11-15',
    }
    const res = await submit(payload)
    expect(res.statusCode).toBe(200)
    expect(res.body).toEqual({ ok: true })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe(endpoint)
    expect(init).toMatchObject({
      method: 'POST', redirect: 'error',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', Referer: 'https://ringsociety.com/privacy-request' },
      signal: expect.any(AbortSignal),
    })
    const sent = JSON.parse(init!.body as string)
    expect(sent).toEqual({
      requestTypes: ['access_or_know', 'appeal'], browserAdvertisingOnly: false,
      firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.test', phone: '555-0100',
      mailingAddress: '123 Example St\nUnit 2', stateOfResidence: 'California',
      additionalInformation: 'Please review.', authorizedAgent: true, agentName: 'Agent',
      agentEmail: 'agent@example.test', priorRequestReference: '2026-11-15', acknowledgment: true,
    })
    expect(sent).not.toHaveProperty('website')
    expect(sent).not.toHaveProperty('formStartedAt')
    expect(JSON.stringify(init)).not.toMatch(/n8n|ghl-secret|secretEndpoint/)
    expect(JSON.stringify(res.body)).not.toContain('formspree')
  })

  it('has no imports of or calls to the lead pipeline', () => {
    const code = readFileSync(resolve(import.meta.dirname, '../api/privacy-request.mjs'), 'utf8')
    expect(code).not.toMatch(/lead-capture|n8n|\bghl\b/i)
  })

  it('permits contact by phone alone and browser-only eligible opt-outs without names', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => success())
    const body = { ...validBody(), requestTypes: ['do_not_sell_or_share', 'targeted_advertising_opt_out'], browserAdvertisingOnly: true, phone: '555-0100' } as Record<string, unknown>
    delete body.firstName
    delete body.lastName
    delete body.email
    const res = await submit(body)
    expect(res.statusCode).toBe(200)
    const sent = JSON.parse(fetchMock.mock.calls[0][1]!.body as string)
    expect(sent).toMatchObject({ phone: '555-0100', browserAdvertisingOnly: true })
    expect(sent).not.toHaveProperty('email')
  })

  it('permits an authorized agent and phone-only contact when required names are provided', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(success())
    const res = await submit({ ...validBody(), requestTypes: ['targeted_advertising_opt_out'], browserAdvertisingOnly: true, authorizedAgent: true, agentName: 'Agent', agentPhone: '555-0101' })
    expect(res.statusCode).toBe(200)
  })

  it('accepts the UI agent-contact reuse payload without treating the second email as a recipient', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(success())
    const res = await submit({ ...validBody(), authorizedAgent: true, agentName: 'Agent', agentEmail: 'ada@example.test' })
    expect(res.statusCode).toBe(200)
    expect(JSON.parse(fetchMock.mock.calls[0][1]!.body as string)).toMatchObject({ email: 'ada@example.test', agentEmail: 'ada@example.test' })
  })

  it('accepts every allowlisted choice together with the required appeal reference', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(success())
    const res = await submit({ ...validBody(), requestTypes: ['do_not_sell_or_share', 'targeted_advertising_opt_out', 'enrichment_or_direct_mail_opt_out', 'access_or_know', 'correct', 'delete', 'appeal', 'other'], priorRequestReference: 'decision date' })
    expect(res.statusCode).toBe(200)
  })
})

describe('privacy request handler: validation and abuse brakes', () => {
  it.each([
    ['missing types', { requestTypes: [] }],
    ['unknown type', { requestTypes: ['erase'] }],
    ['duplicate type', { requestTypes: ['delete', 'delete'] }],
    ['non-array types', { requestTypes: 'delete' }],
    ['missing first name', { firstName: ' ' }],
    ['missing last name', { lastName: undefined }],
    ['missing contact', { email: undefined, phone: '' }],
    ['invalid email', { email: 'not an email' }],
    ['state missing', { stateOfResidence: ' ' }],
    ['missing acknowledgment', { acknowledgment: false }],
    ['nonboolean browser flag', { browserAdvertisingOnly: 'false' }],
    ['nonboolean agent flag', { authorizedAgent: 'false' }],
    ['ineligible browser opt-out', { requestTypes: ['delete'], browserAdvertisingOnly: true }],
    ['agent requires consumer name even for browser only', { requestTypes: ['do_not_sell_or_share'], browserAdvertisingOnly: true, authorizedAgent: true, firstName: undefined, agentName: 'Agent', agentPhone: '555-0100' }],
    ['agent missing name', { authorizedAgent: true, agentPhone: '555-0100' }],
    ['agent missing contact', { authorizedAgent: true, agentName: 'Agent' }],
    ['agent invalid email', { authorizedAgent: true, agentName: 'Agent', agentEmail: 'invalid' }],
    ['agent details without flag', { agentName: 'Agent' }],
    ['appeal missing reference', { requestTypes: ['appeal'] }],
    ['reference without appeal', { priorRequestReference: '2026-11-15' }],
    ['non-string name', { firstName: 123 }],
    ['unknown field', { _redirect: 'https://attacker.test' }],
    ['recipient override', { _replyto: 'attacker@example.test' }],
    ['honeypot', { website: 'spam.example' }],
    ['missing honeypot', { website: undefined }],
    ['missing timestamp', { formStartedAt: undefined }],
    ['timestamp string', { formStartedAt: '1' }],
    ['too fast', { formStartedAt: () => Date.now() }],
    ['future timestamp', { formStartedAt: () => Date.now() + 1000 }],
    ['control character', { firstName: 'Ada\r\nInjected' }],
  ])('rejects %s before sending', async (_label, patch) => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    const revised = Object.fromEntries(Object.entries(patch).map(([key, value]) => [key, typeof value === 'function' ? value() : value]))
    const res = await submit({ ...validBody(), ...revised })
    expect(res.statusCode).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each([
    ['firstName', 100], ['lastName', 100], ['email', 254], ['phone', 40],
    ['mailingAddress', 300], ['stateOfResidence', 100], ['additionalInformation', 2000],
    ['agentName', 200], ['agentEmail', 254], ['agentPhone', 40], ['priorRequestReference', 200], ['website', 200],
  ])('rejects %s beyond its UI length limit', async (field, limit) => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    const res = await submit({ ...validBody(), [field]: 'x'.repeat(limit + 1) })
    expect(res.statusCode).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each([null, [], 'bad', JSON.stringify(validBody()), 10])('rejects non-object JSON body %#', async (body) => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    const res = await submit(body)
    expect(res.statusCode).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('catches malformed JSON raised by the platform request getter', async () => {
    const req = request()
    Object.defineProperty(req, 'body', { get() { throw new SyntaxError('sensitive data') } })
    const res = response()
    await privacyRequest(req, res)
    expect(res.statusCode).toBe(400)
    expect(JSON.stringify(res.body)).not.toContain('sensitive')
  })

  it.each(['text/plain', 'text/html', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x', 'application/jsonp', ''])('rejects %s to prevent browser form fallback', async (contentType) => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    const res = await submit(validBody(), { headers: { origin: 'https://ringsociety.com', 'content-type': contentType } })
    expect(res.statusCode).toBe(415)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects disallowed origins, query strings, methods and oversized payloads', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    expect((await submit(validBody(), { method: 'GET' })).statusCode).toBe(405)
    expect((await submit(validBody(), { headers: { origin: 'https://ringsociety.com.attacker.test', 'content-type': 'application/json' } })).statusCode).toBe(403)
    expect((await submit(validBody(), { headers: { 'content-type': 'application/json' } })).statusCode).toBe(403)
    expect((await submit(validBody(), { url: '/api/privacy-request?email=private' })).statusCode).toBe(400)
    expect((await submit(validBody(), { headers: { origin: 'https://ringsociety.com', 'content-type': 'application/json', 'content-length': '16385' } })).statusCode).toBe(413)
    expect((await submit({ ...validBody(), additionalInformation: 'x'.repeat(17000) })).statusCode).toBe(413)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('allows only known or Vercel-supplied preview origins, not arbitrary lookalikes', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => success())
    process.env.VERCEL_URL = 'real-preview.vercel.app'
    expect((await submit(validBody(), { headers: { origin: 'https://real-preview.vercel.app', 'content-type': 'application/json' } })).statusCode).toBe(200)
    expect((await submit(validBody(), { headers: { origin: 'https://ringsociety-fake.vercel.app', 'content-type': 'application/json' } })).statusCode).toBe(403)
  })

  it('limits attempts per instance and client, including invalid submissions', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => success())
    for (let i = 0; i < 5; i++) expect((await submit({ ...validBody(), firstName: '' })).statusCode).toBe(400)
    const limited = await submit()
    expect(limited.statusCode).toBe(429)
    expect(limited.headers['retry-after']).toBe('600')
    expect(fetchMock).not.toHaveBeenCalled()
    expect((await submit(validBody(), { socket: { remoteAddress: '203.0.113.11' } })).statusCode).toBe(200)
  })
})

describe('privacy request handler: provider configuration and outcomes', () => {
  it.each([
    undefined, '', 'http://formspree.io/f/id', 'https://formspree.io/f/',
    'https://formspree.io/f/id?recipient=attacker', 'https://formspree.io/f/id#x',
    'https://formspree.io/f/id/extra', 'https://formspree.io/f/%69d',
    'https://formspree.io.evil.test/f/id', 'https://formspree.io@evil.test/f/id',
    'https://user@formspree.io/f/id', 'https://formspree.io:443/f/id',
    'https://formspree.io/f/../id', 'https://formspree.io/f/id\n',
    'https://formspree.io/f/' + 'a'.repeat(129),
  ])('fails closed for invalid endpoint %# without leakage', async (value) => {
    if (value === undefined) delete process.env.FORMSPREE_PRIVACY_ENDPOINT
    else process.env.FORMSPREE_PRIVACY_ENDPOINT = value
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    const res = await submit()
    expect(res.statusCode).toBe(503)
    expect(res.body.ok).not.toBe(true)
    expect(JSON.stringify(res.body)).not.toMatch(/formspree|attacker|evil\.test/i)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each([
    ['upstream 400', () => new Response('{"errors":[{"message":"private"}]}', { status: 400, headers: { 'content-type': 'application/json' } })],
    ['upstream 429', () => new Response('{"error":"rate limit"}', { status: 429, headers: { 'content-type': 'application/json' } })],
    ['upstream 500 with success-shaped JSON', () => new Response('{"next":"https://formspree.io/thanks"}', { status: 500, headers: { 'content-type': 'application/json' } })],
    ['upstream redirect', () => new Response(null, { status: 302, headers: { location: 'https://evil.test' } })],
    ['HTTP success with provider errors', () => new Response('{"next":"https://formspree.io/thanks","errors":[{"message":"private"}]}', { status: 200, headers: { 'content-type': 'application/json' } })],
    ['HTTP success with error string', () => new Response('{"next":"https://formspree.io/thanks","error":"private"}', { status: 200, headers: { 'content-type': 'application/json' } })],
    ['success with ok false', () => new Response('{"next":"https://formspree.io/thanks","ok":false}', { status: 200, headers: { 'content-type': 'application/json' } })],
    ['success with success false', () => new Response('{"next":"https://formspree.io/thanks","success":false}', { status: 200, headers: { 'content-type': 'application/json' } })],
    ['success with failed status', () => new Response('{"next":"https://formspree.io/thanks","status":"failed"}', { status: 200, headers: { 'content-type': 'application/json' } })],
    ['pending payment response', () => new Response('{"next":"x","stripe":{},"resubmitKey":"secret"}', { status: 200, headers: { 'content-type': 'application/json' } })],
    ['generic ok without provider acceptance', () => new Response('{"ok":true}', { status: 200, headers: { 'content-type': 'application/json' } })],
    ['empty JSON', () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } })],
    ['HTML 200', () => new Response('<html>OK</html>', { status: 200, headers: { 'content-type': 'text/html' } })],
    ['malformed JSON', () => new Response('{', { status: 200, headers: { 'content-type': 'application/json' } })],
    ['204 empty', () => new Response(null, { status: 204 })],
    ['oversized JSON', () => new Response(JSON.stringify({ next: 'x'.repeat(33000) }), { status: 200, headers: { 'content-type': 'application/json' } })],
  ])('does not confirm %s', async (_label, factory) => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(factory())
    const res = await submit()
    expect(res.statusCode).toBe(502)
    expect(res.body.ok).not.toBe(true)
    expect(JSON.stringify(res.body)).not.toMatch(/private|formspree|secret|evil\.test/i)
    expect(res.body.error).toMatch(/could not confirm whether/i)
  })

  it('does not expose a network exception, configured endpoint, or personal data', async () => {
    process.env.FORMSPREE_PRIVACY_ENDPOINT = secretEndpoint
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {})
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error(`private ada@example.test ${secretEndpoint}`))
    const res = await submit()
    expect(res.statusCode).toBe(502)
    expect(JSON.stringify(res.body)).not.toMatch(/ada@example|secretEndpoint|formspree/i)
    expect(errorLog).not.toHaveBeenCalled()
    expect(log).not.toHaveBeenCalled()
  })

  it('aborts a stalled provider call and describes the ambiguous result without claiming failure', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise(() => {}))
    const pending = submit()
    await vi.advanceTimersByTimeAsync(8001)
    const res = await pending
    expect(res.statusCode).toBe(502)
    expect(res.body.error).toMatch(/could not confirm whether/i)
    expect(res.body.error).toMatch(/repeat may create a duplicate/i)
    expect((fetchMock.mock.calls[0][1]!.signal as AbortSignal).aborted).toBe(true)
  })

  it('cancels a stalled response body at the same timeout', async () => {
    vi.useFakeTimers()
    const cancel = vi.fn()
    const body = new ReadableStream({ start() {}, cancel })
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(body, { status: 200, headers: { 'content-type': 'application/json' } }))
    const pending = submit()
    await vi.advanceTimersByTimeAsync(8001)
    const res = await pending
    expect(res.statusCode).toBe(502)
    expect(cancel).toHaveBeenCalledOnce()
  })
})
