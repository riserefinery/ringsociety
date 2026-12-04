import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { existsSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { resolve } from 'node:path'
import { chromium, type Browser, type Route } from 'playwright'
import react from '@vitejs/plugin-react'
import { createServer, type Plugin, type ViteDevServer } from 'vite'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import PrivacyRequestForm from '../src/components/PrivacyRequestForm'
import PrivacyRequest from '../src/pages/PrivacyRequest'
import { submitPrivacyRequest, type PrivacyRequestPayload } from '../src/lib/privacyRequest'

const payload: PrivacyRequestPayload = {
  requestTypes: ['delete'], firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.test',
  stateOfResidence: 'California', browserAdvertisingOnly: false, authorizedAgent: false,
  acknowledgment: true, website: '', formStartedAt: 123456789,
}

describe('privacy request client contract', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('posts only to the dedicated same-origin endpoint and requires explicit JSON acceptance', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"ok":true}', { status: 200, headers: { 'content-type': 'application/json; charset=utf-8' } }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(submitPrivacyRequest(payload)).resolves.toBeUndefined()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, options] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/privacy-request')
    expect(options).toMatchObject({ method: 'POST', redirect: 'error', credentials: 'same-origin', cache: 'no-store' })
    expect(JSON.parse(options.body)).toEqual(payload)
  })

  it.each([
    ['200 HTML', () => new Response('<html>not an API</html>', { status: 200, headers: { 'content-type': 'text/html' } })],
    ['200 malformed JSON', () => new Response('{', { status: 200, headers: { 'content-type': 'application/json' } })],
    ['200 JSON without ok', () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } })],
    ['200 ok false', () => new Response('{"ok":false}', { status: 200, headers: { 'content-type': 'application/json' } })],
    ['200 truthy string', () => new Response('{"ok":"true"}', { status: 200, headers: { 'content-type': 'application/json' } })],
    ['204 empty', () => new Response(null, { status: 204 })],
    ['500 even with ok true', () => new Response('{"ok":true}', { status: 500, headers: { 'content-type': 'application/json' } })],
  ])('does not report success for %s', async (_label, response) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response()))
    await expect(submitPrivacyRequest(payload)).rejects.toThrow(/could not confirm whether your request was received.*duplicate/i)
  })

  it('does not report success on network failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('network failure')))
    await expect(submitPrivacyRequest(payload)).rejects.toThrow(/could not confirm whether your request was received.*duplicate/i)
  })
})

describe('privacy request initial markup', () => {
  it('disables every form control until hydration and has a safe POST action', () => {
    const html = renderToString(createElement(PrivacyRequestForm))
    const openingForm = html.match(/<form\b[^>]*>/)?.[0]
    expect(openingForm).toContain('method="post"')
    expect(openingForm).toContain('action="/api/privacy-request"')
    const gated = html.match(/<fieldset\b[^>]*disabled=""[^>]*>[\s\S]*<\/fieldset>/)?.[0]
    expect(gated).toBeDefined()
    const all = html.match(/<(?:input|textarea|select|button)\b[^>]*>/g) ?? []
    expect(gated?.match(/<(?:input|textarea|select|button)\b[^>]*>/g)).toEqual(all)
    expect(html).toContain('name="website"')
    expect(html).toContain('Social Security numbers')
    expect(html).toContain('passwords')
    expect(html).toContain('financial-account numbers')
    expect(html).not.toMatch(/n8n|lead-capture|hello@ringsociety\.com/i)
  })

  it('uses the shared page header without a third-party hero image', () => {
    const html = renderToString(createElement(PrivacyRequest))
    expect(html).toContain('Submit a Privacy Request')
    expect(html).toContain('data:image/svg+xml')
    expect(html).not.toMatch(/https?:\/\//i)
  })
})

describe.skipIf(!existsSync('/usr/bin/chromium'))('privacy request browser behavior (API intercepted)', () => {
  let server: ViteDevServer
  let browser: Browser
  let origin: string

  beforeAll(async () => {
    const fixturePlugin: Plugin = {
      name: 'privacy-test-virtual-entry',
      resolveId(id) { return id === 'virtual:privacy-form-test' ? '\0virtual:privacy-form-test' : null },
      load(id) {
        if (id !== '\0virtual:privacy-form-test') return null
        return `import React from 'react'; import { hydrateRoot } from 'react-dom/client'; import PrivacyRequestForm from '/src/components/PrivacyRequestForm.tsx'; hydrateRoot(document.getElementById('root'), React.createElement(PrivacyRequestForm));`
      },
    }
    server = await createServer({ configFile: false, root: resolve(import.meta.dirname, '..'), logLevel: 'silent', plugins: [fixturePlugin, react()], server: { host: '127.0.0.1', port: 0, hmr: false } })
    await server.listen()
    origin = `http://127.0.0.1:${(server.httpServer!.address() as AddressInfo).port}`
    browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true, args: ['--no-sandbox'] })
  }, 30000)

  afterAll(async () => { await browser?.close(); await server?.close() })

  async function fixture(onApi: (route: Route) => Promise<void>, javascriptEnabled = true) {
    const context = await browser.newContext({ javaScriptEnabled: javascriptEnabled })
    const requests: string[] = []
    const external: string[] = []
    await context.route('**/*', async (route) => {
      const url = new URL(route.request().url())
      requests.push(route.request().url())
      if (url.origin !== origin) { external.push(route.request().url()); return route.abort() }
      if (url.pathname === '/fixture') {
        const html = renderToString(createElement(PrivacyRequestForm))
        return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: `<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root">${html}</div><script type="module" src="/@id/__x00__virtual:privacy-form-test"></script></body></html>` })
      }
      if (url.pathname === '/api/privacy-request') return onApi(route)
      return route.continue()
    })
    const page = await context.newPage()
    const pageErrors: string[] = []
    page.on('pageerror', (error) => pageErrors.push(error.message))
    page.on('console', (message) => { if (message.type() === 'error' && /hydrat|did not match/i.test(message.text())) pageErrors.push(message.text()) })
    await page.goto(`${origin}/fixture`, { waitUntil: 'load' })
    if (javascriptEnabled) await expect.poll(() => page.locator('[name="firstName"]').isEnabled(), { timeout: 10000 }).toBe(true)
    return { context, page, requests, external, pageErrors }
  }

  it('cannot be submitted by a user with JavaScript disabled', async () => {
    let calls = 0
    const { context, page, external } = await fixture(async (route) => { calls++; await route.fulfill({ status: 200 }) }, false)
    try {
      for (const control of await page.locator('form input, form textarea, form button').all()) expect(await control.isDisabled()).toBe(true)
      expect(await page.getByText(/available once JavaScript loads/).count()).toBe(1)
      expect(calls).toBe(0)
      expect(external).toEqual([])
    } finally { await context.close() }
  })

  it('requires types, contact, state, acknowledgement and names, and retries after unsuccessful responses', async () => {
    const bodies: any[] = []
    const { context, page, external, pageErrors, requests } = await fixture(async (route) => {
      bodies.push(JSON.parse(route.request().postData()!))
      if (bodies.length === 1) return route.fulfill({ status: 200, contentType: 'text/html', body: '<html>fallback</html>' })
      if (bodies.length === 2) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":false}' })
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
    })
    try {
      const submit = page.getByRole('button', { name: 'Submit Privacy Request' })
      await submit.click()
      expect(await page.getByText('Select at least one request type.').count()).toBe(1)
      expect(await page.getByText('Enter an email address or phone number.').count()).toBe(1)
      expect(await page.getByText('Enter the state or territory of residence.').count()).toBe(1)
      expect(await page.getByText('Please confirm the acknowledgment.').count()).toBe(1)
      expect(await page.locator('[name="requestTypes"]').first().getAttribute('aria-invalid')).toBe('true')
      expect(bodies).toHaveLength(0)
      await page.getByLabel('Delete my personal information', { exact: true }).check()
      await page.locator('[name="firstName"]').fill('Ada')
      await page.locator('[name="lastName"]').fill('Lovelace')
      await page.locator('[name="email"]').fill('ada@example.test')
      await page.locator('[name="stateOfResidence"]').fill('California')
      await page.locator('[name="acknowledgment"]').check()
      for (let i = 0; i < 2; i++) {
        await submit.click()
        await expect.poll(() => page.getByRole('alert').count()).toBeGreaterThan(0)
        await expect.poll(() => bodies.length).toBe(i + 1)
        expect(await page.getByText(/Your privacy request was submitted/).count()).toBe(0)
        expect(await page.getByRole('alert').last().innerText()).toMatch(/could not confirm whether your request was received.*duplicate/i)
        expect(await page.locator('[name="firstName"]').inputValue()).toBe('Ada')
      }
      await submit.click()
      await expect.poll(() => bodies.length).toBe(3)
      await page.getByText(/Your privacy request was submitted/).waitFor()
      expect(bodies[0]).toEqual({ ...payload, formStartedAt: expect.any(Number) })
      expect(bodies[0].formStartedAt).toBeGreaterThan(Date.now() - 60000)
      expect(external).toEqual([])
      expect(pageErrors).toEqual([])
      expect(requests.filter((url) => /\/api\//.test(url))).toEqual(Array(3).fill(`${origin}/api/privacy-request`))
    } finally { await context.close() }
  }, 30000)

  it('permits a phone-only browser-based opt-out without a name, but removes the exception for broader requests', async () => {
    const bodies: any[] = []
    const { context, page, external, pageErrors } = await fixture(async (route) => {
      bodies.push(JSON.parse(route.request().postData()!))
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
    })
    try {
      await page.getByLabel('Opt me out of targeted advertising', { exact: true }).check()
      await page.locator('[name="browserAdvertisingOnly"]').check()
      expect(await page.locator('[name="firstName"]').getAttribute('required')).toBeNull()
      await page.getByLabel('Delete my personal information', { exact: true }).check()
      expect(await page.locator('[name="browserAdvertisingOnly"]').count()).toBe(0)
      expect(await page.locator('[name="firstName"]').getAttribute('required')).not.toBeNull()
      await page.getByLabel('Delete my personal information', { exact: true }).uncheck()
      await page.locator('[name="browserAdvertisingOnly"]').check()
      await page.locator('[name="phone"]').fill('555-0100')
      await page.locator('[name="stateOfResidence"]').fill('Guam')
      await page.locator('[name="acknowledgment"]').check()
      await page.getByRole('button', { name: 'Submit Privacy Request' }).click()
      await page.getByText(/Your privacy request was submitted/).waitFor()
      expect(bodies[0]).toMatchObject({ requestTypes: ['targeted_advertising_opt_out'], browserAdvertisingOnly: true, phone: '555-0100', stateOfResidence: 'Guam' })
      expect(bodies[0]).not.toHaveProperty('firstName')
      expect(bodies[0]).not.toHaveProperty('lastName')
      expect(bodies[0]).not.toHaveProperty('email')
      expect(external).toEqual([])
      expect(pageErrors).toEqual([])
    } finally { await context.close() }
  }, 30000)

  it('validates multiple choices, appeals, and authorized-agent details accessibly', async () => {
    const bodies: any[] = []
    const { context, page, external, pageErrors } = await fixture(async (route) => {
      bodies.push(JSON.parse(route.request().postData()!))
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
    })
    try {
      await page.getByLabel('Access or know my personal information', { exact: true }).check()
      await page.getByLabel('Appeal a prior privacy-request decision', { exact: true }).check()
      await page.locator('[name="authorizedAgent"]').check()
      await page.locator('[name="agentUsePrimaryContact"]').uncheck()
      await page.locator('[name="firstName"]').fill('Grace')
      await page.locator('[name="lastName"]').fill('Hopper')
      await page.locator('[name="phone"]').fill('555-0123')
      await page.locator('[name="stateOfResidence"]').fill('New York')
      await page.locator('[name="acknowledgment"]').check()
      await page.getByRole('button', { name: 'Submit Privacy Request' }).click()
      expect(await page.getByText('Enter the prior request reference or decision date.').count()).toBe(1)
      expect(await page.getByText('Enter the authorized agent’s name.').count()).toBe(1)
      expect(await page.getByText('Enter an email address or phone number for the authorized agent.').count()).toBe(1)
      expect(await page.locator('[name="agentEmail"]').getAttribute('aria-invalid')).toBe('true')
      expect(bodies).toHaveLength(0)
      await page.locator('[name="agentName"]').fill('Ada Agent')
      await page.locator('[name="agentEmail"]').fill('agent@example.test')
      await page.locator('[name="priorRequestReference"]').fill('2026-11-15')
      await page.locator('[name="mailingAddress"]').fill('123 Example St')
      await page.locator('[name="additionalInformation"]').fill('Please review the earlier decision.')
      await page.getByRole('button', { name: 'Submit Privacy Request' }).click()
      await page.getByText(/Your privacy request was submitted/).waitFor()
      expect(bodies[0]).toMatchObject({ requestTypes: ['access_or_know', 'appeal'], authorizedAgent: true, agentName: 'Ada Agent', agentEmail: 'agent@example.test', priorRequestReference: '2026-11-15', mailingAddress: '123 Example St' })
      expect(external).toEqual([])
      expect(pageErrors).toEqual([])
    } finally { await context.close() }
  }, 30000)

  it('lets an authorized agent reuse their email or phone rather than entering it twice', async () => {
    const bodies: any[] = []
    const { context, page } = await fixture(async (route) => {
      bodies.push(JSON.parse(route.request().postData()!))
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })
    })
    try {
      await page.getByLabel('Correct my personal information', { exact: true }).check()
      await page.locator('[name="authorizedAgent"]').check()
      await page.locator('[name="firstName"]').fill('Grace')
      await page.locator('[name="lastName"]').fill('Hopper')
      await page.locator('[name="email"]').fill('agent@example.test')
      await page.locator('[name="stateOfResidence"]').fill('New York')
      await page.locator('[name="agentName"]').fill('Ada Agent')
      await page.locator('[name="acknowledgment"]').check()
      await page.getByRole('button', { name: 'Submit Privacy Request' }).click()
      await page.getByText(/Your privacy request was submitted/).waitFor()
      expect(bodies[0]).toMatchObject({ authorizedAgent: true, email: 'agent@example.test', agentEmail: 'agent@example.test' })
      expect(bodies[0]).not.toHaveProperty('agentUsePrimaryContact')
    } finally { await context.close() }
  }, 30000)
})
