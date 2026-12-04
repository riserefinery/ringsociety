export const PRIVACY_REQUEST_TYPES = [
  { value: 'do_not_sell_or_share', label: 'Do not sell or share my personal information' },
  { value: 'targeted_advertising_opt_out', label: 'Opt me out of targeted advertising' },
  { value: 'enrichment_or_direct_mail_opt_out', label: 'Do not use my information for nonessential enrichment or Ring Society marketing direct mail' },
  { value: 'access_or_know', label: 'Access or know my personal information' },
  { value: 'correct', label: 'Correct my personal information' },
  { value: 'delete', label: 'Delete my personal information' },
  { value: 'appeal', label: 'Appeal a prior privacy-request decision' },
  { value: 'other', label: 'Another privacy request' },
] as const

export type PrivacyRequestType = (typeof PRIVACY_REQUEST_TYPES)[number]['value']

/** Fields are intentionally separate from the marketing lead-capture contract. */
export type PrivacyRequestPayload = {
  requestTypes: PrivacyRequestType[]
  browserAdvertisingOnly: boolean
  firstName?: string
  lastName?: string
  email?: string
  phone?: string
  mailingAddress?: string
  stateOfResidence: string
  additionalInformation?: string
  authorizedAgent: boolean
  agentName?: string
  agentEmail?: string
  agentPhone?: string
  priorRequestReference?: string
  acknowledgment: true
  website: string
  formStartedAt: number
}

export function isBrowserAdvertisingOnlyEligible(types: PrivacyRequestType[]): boolean {
  return types.length > 0 && types.every((type) => type === 'do_not_sell_or_share' || type === 'targeted_advertising_opt_out')
}

/** A 2xx response is not sufficient: the endpoint must explicitly confirm acceptance as JSON. */
export async function submitPrivacyRequest(payload: PrivacyRequestPayload): Promise<void> {
  const unconfirmed = 'We could not confirm whether your request was received. Before trying again, please use another contact method; a second submission could create a duplicate.'
  let response: Response
  try {
    response = await fetch('/api/privacy-request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      body: JSON.stringify(payload),
    })
  } catch {
    throw new Error(unconfirmed)
  }

  const contentType = response.headers.get('content-type') ?? ''
  if (!response.ok || !/^application\/(?:[\w.+-]+\+)?json(?:\s*;|\s*$)/i.test(contentType)) {
    throw new Error(unconfirmed)
  }
  let result: unknown
  try {
    result = await response.json()
  } catch {
    throw new Error(unconfirmed)
  }
  if (!result || typeof result !== 'object' || Array.isArray(result) || (result as { ok?: unknown }).ok !== true) {
    throw new Error(unconfirmed)
  }
}
