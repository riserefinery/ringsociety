import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { SolidButton, serif } from './ui'
import {
  isBrowserAdvertisingOnlyEligible,
  PRIVACY_REQUEST_TYPES,
  submitPrivacyRequest,
  type PrivacyRequestPayload,
  type PrivacyRequestType,
} from '../lib/privacyRequest'

type Values = {
  requestTypes: PrivacyRequestType[]
  browserAdvertisingOnly: boolean
  firstName: string
  lastName: string
  email: string
  phone: string
  mailingAddress: string
  stateOfResidence: string
  additionalInformation: string
  authorizedAgent: boolean
  agentUsePrimaryContact: boolean
  agentName: string
  agentEmail: string
  agentPhone: string
  priorRequestReference: string
  acknowledgment: boolean
  website: string
}

type Errors = Record<string, string>

const initialValues: Values = {
  requestTypes: [], browserAdvertisingOnly: false, firstName: '', lastName: '', email: '', phone: '',
  mailingAddress: '', stateOfResidence: '', additionalInformation: '', authorizedAgent: false,
  agentUsePrimaryContact: true, agentName: '', agentEmail: '', agentPhone: '', priorRequestReference: '', acknowledgment: false, website: '',
}
const inputClass = 'mt-2 w-full border-b border-[#a8aea8] bg-transparent px-0 pb-2 text-[16px] text-[#1b211d] outline-none focus:border-[#173d2c] focus:ring-2 focus:ring-[#173d2c]/30'
const labelClass = 'block text-[14px] font-semibold leading-[1.5] text-[#173d2c]'
const helperClass = 'mt-1 text-[13px] leading-[1.5] text-[#505a53]'
const checkboxClass = 'mt-1 h-4 w-4 shrink-0 accent-[#173d2c] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#173d2c]'

function ErrorText({ id, children }: { id: string; children?: string }) {
  return children ? <p id={id} className="mt-2 text-[13px] font-semibold leading-[1.5] text-[#9b3131]">{children}</p> : null
}

export default function PrivacyRequestForm({ className = '' }: { className?: string }) {
  const id = useId()
  const [values, setValues] = useState<Values>(initialValues)
  const [errors, setErrors] = useState<Errors>({})
  const [ready, setReady] = useState(false)
  const [status, setStatus] = useState<'idle' | 'sending' | 'error' | 'success'>('idle')
  const [submissionError, setSubmissionError] = useState('')
  const startedAt = useRef(0)
  const sending = useRef(false)
  const formRef = useRef<HTMLFormElement>(null)
  const [focusName, setFocusName] = useState<string | null>(null)

  useEffect(() => {
    if (!startedAt.current) startedAt.current = Date.now()
    setReady(true)
  }, [])

  useEffect(() => {
    if (!focusName) return
    formRef.current?.querySelector<HTMLElement>(`[name="${focusName}"]`)?.focus()
    setFocusName(null)
  }, [focusName])

  const browserOnlyEligible = isBrowserAdvertisingOnlyEligible(values.requestTypes)
  const nameRequired = !values.browserAdvertisingOnly || values.authorizedAgent
  const isAppeal = values.requestTypes.includes('appeal')
  const errorId = (field: string) => `${id}-${field}-error`
  const setValue = <K extends keyof Values>(key: K, value: Values[K]) => {
    setValues((current) => ({ ...current, [key]: value }))
    setErrors((current) => {
      const next = { ...current }
      delete next[key]
      if (key === 'email' || key === 'phone') delete next.contact
      if (key === 'agentEmail' || key === 'agentPhone') delete next.agentContact
      if (key === 'authorizedAgent' && value === false) {
        delete next.agentName
        delete next.agentContact
        delete next.agentEmail
      }
      if (key === 'agentUsePrimaryContact' && value === true) {
        delete next.agentContact
        delete next.agentEmail
      }
      if (key === 'browserAdvertisingOnly' && value === true && !values.authorizedAgent) {
        delete next.firstName
        delete next.lastName
      }
      return next
    })
  }

  const setRequestType = (type: PrivacyRequestType, checked: boolean) => {
    setValues((current) => {
      const requestTypes = checked ? [...current.requestTypes, type] : current.requestTypes.filter((value) => value !== type)
      return { ...current, requestTypes, browserAdvertisingOnly: isBrowserAdvertisingOnlyEligible(requestTypes) && current.browserAdvertisingOnly }
    })
    setErrors((current) => {
      const next = { ...current }
      delete next.requestTypes
      if (type === 'appeal' && !checked) delete next.priorRequestReference
      return next
    })
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!ready || sending.current) return
    const form = event.currentTarget
    const next: Errors = {}
    if (!values.requestTypes.length) next.requestTypes = 'Select at least one request type.'
    if (nameRequired && !values.firstName.trim()) next.firstName = 'Enter the first name of the person this request is about.'
    if (nameRequired && !values.lastName.trim()) next.lastName = 'Enter the last name of the person this request is about.'
    if (!values.email.trim() && !values.phone.trim()) next.contact = 'Enter an email address or phone number.'
    const emailInput = form.elements.namedItem('email') as HTMLInputElement | null
    if (values.email.trim() && emailInput?.validity.typeMismatch) next.email = 'Enter a valid email address.'
    if (!values.stateOfResidence.trim()) next.stateOfResidence = 'Enter the state or territory of residence.'
    if (values.authorizedAgent) {
      if (!values.agentName.trim()) next.agentName = 'Enter the authorized agent’s name.'
      if (!values.agentUsePrimaryContact && !values.agentEmail.trim() && !values.agentPhone.trim()) next.agentContact = 'Enter an email address or phone number for the authorized agent.'
      const agentEmailInput = form.elements.namedItem('agentEmail') as HTMLInputElement | null
      if (!values.agentUsePrimaryContact && values.agentEmail.trim() && agentEmailInput?.validity.typeMismatch) next.agentEmail = 'Enter a valid email address for the authorized agent.'
    }
    if (isAppeal && !values.priorRequestReference.trim()) next.priorRequestReference = 'Enter the prior request reference or decision date.'
    if (!values.acknowledgment) next.acknowledgment = 'Please confirm the acknowledgment.'

    setErrors(next)
    if (Object.keys(next).length) {
      const first = Object.keys(next)[0]
      const targetName = first === 'contact' ? 'email' : first === 'agentContact' ? 'agentEmail' : first
      setFocusName(targetName)
      return
    }

    const optional = (value: string) => value.trim() || undefined
    const payload: PrivacyRequestPayload = {
      requestTypes: values.requestTypes,
      browserAdvertisingOnly: values.browserAdvertisingOnly && browserOnlyEligible,
      firstName: optional(values.firstName),
      lastName: optional(values.lastName),
      email: optional(values.email),
      phone: optional(values.phone),
      mailingAddress: optional(values.mailingAddress),
      stateOfResidence: values.stateOfResidence.trim(),
      additionalInformation: optional(values.additionalInformation),
      authorizedAgent: values.authorizedAgent,
      agentName: values.authorizedAgent ? optional(values.agentName) : undefined,
      agentEmail: values.authorizedAgent ? optional(values.agentUsePrimaryContact ? values.email : values.agentEmail) : undefined,
      agentPhone: values.authorizedAgent ? optional(values.agentUsePrimaryContact ? values.phone : values.agentPhone) : undefined,
      priorRequestReference: isAppeal ? optional(values.priorRequestReference) : undefined,
      acknowledgment: true,
      website: values.website,
      formStartedAt: startedAt.current,
    }
    sending.current = true
    setStatus('sending')
    setSubmissionError('')
    try {
      await submitPrivacyRequest(payload)
      setStatus('success')
    } catch (error) {
      setSubmissionError(error instanceof Error ? error.message : 'We could not submit your privacy request. Please try again.')
      setStatus('error')
    } finally {
      sending.current = false
    }
  }

  if (status === 'success') {
    return (
      <div role="status" aria-live="polite" className={`text-[#173d2c] ${className}`}>
        <p className="text-[26px] leading-[1.2]" style={{ fontFamily: serif }}>Thank you. Your privacy request was submitted.</p>
        <p className="body-copy mt-4">We will review it and respond within the timeframe required by applicable law. We may contact you if we need information to locate your record or verify your identity.</p>
      </div>
    )
  }

  return (
    <form ref={formRef} method="post" action="/api/privacy-request" onSubmit={submit} noValidate className={`text-left ${className}`}>
      {!ready && <p className={`${helperClass} mb-5`}>This form is available once JavaScript loads. If it does not load, see <a href="/privacy-choices" className="underline underline-offset-2">Privacy Choices</a> for another way to submit a request.</p>}
      {Object.keys(errors).length > 0 && <p role="alert" className="mb-5 text-[14px] font-semibold text-[#9b3131]">Please review the marked fields below.</p>}
      <fieldset disabled={!ready || status === 'sending'} className="contents">
        <div aria-hidden="true" className="absolute -left-[10000px] top-auto h-px w-px overflow-hidden">
          <label htmlFor={`${id}-website`}>Leave this field empty</label>
          <input id={`${id}-website`} name="website" value={values.website} onChange={(event) => setValue('website', event.target.value)} type="text" maxLength={200} tabIndex={-1} autoComplete="off" />
        </div>
        <div className="flex flex-col gap-7">
          <fieldset aria-describedby={errors.requestTypes ? errorId('requestTypes') : undefined}>
            <legend className={labelClass}>What would you like Ring Society to do? (required)</legend>
            <p className={helperClass}>Select all that apply.</p>
            <div className="mt-4 flex flex-col gap-3">
              {PRIVACY_REQUEST_TYPES.map((type) => (
                <label key={type.value} className="flex items-start gap-3 text-[14px] leading-[1.5] text-[#303a33]">
                  <input name="requestTypes" type="checkbox" value={type.value} checked={values.requestTypes.includes(type.value)} onChange={(event) => setRequestType(type.value, event.target.checked)} aria-invalid={!!errors.requestTypes} aria-describedby={errors.requestTypes ? errorId('requestTypes') : undefined} className={checkboxClass} />
                  <span>{type.label}</span>
                </label>
              ))}
            </div>
            <ErrorText id={errorId('requestTypes')}>{errors.requestTypes}</ErrorText>
          </fieldset>

          {browserOnlyEligible && (
            <div>
              <label className="flex items-start gap-3 text-[14px] leading-[1.5] text-[#303a33]">
                <input name="browserAdvertisingOnly" type="checkbox" checked={values.browserAdvertisingOnly} onChange={(event) => setValue('browserAdvertisingOnly', event.target.checked)} className={checkboxClass} />
                <span>This request is only for a browser-based advertising opt-out.</span>
              </label>
              <p className={`${helperClass} ml-7`}>For information associated with other identifiers or interactions, do not select this option. This form does not automatically change your browser settings.</p>
            </div>
          )}

          <div>
            <p className={labelClass}>Your name</p>
            <p className={helperClass}>Enter the name of the person this request is about, associated with Ring Society interactions. {nameRequired ? 'First and last name are required.' : 'Optional for a browser-based advertising opt-out only.'}</p>
            <div className="mt-4 grid gap-6 sm:grid-cols-2">
              <div>
                <label htmlFor={`${id}-firstName`} className={labelClass}>First name {nameRequired ? '(required)' : '(optional)'}</label>
                <input id={`${id}-firstName`} name="firstName" value={values.firstName} onChange={(event) => setValue('firstName', event.target.value)} required={nameRequired} maxLength={100} autoComplete="given-name" aria-invalid={!!errors.firstName} aria-describedby={errors.firstName ? errorId('firstName') : undefined} className={inputClass} />
                <ErrorText id={errorId('firstName')}>{errors.firstName}</ErrorText>
              </div>
              <div>
                <label htmlFor={`${id}-lastName`} className={labelClass}>Last name {nameRequired ? '(required)' : '(optional)'}</label>
                <input id={`${id}-lastName`} name="lastName" value={values.lastName} onChange={(event) => setValue('lastName', event.target.value)} required={nameRequired} maxLength={100} autoComplete="family-name" aria-invalid={!!errors.lastName} aria-describedby={errors.lastName ? errorId('lastName') : undefined} className={inputClass} />
                <ErrorText id={errorId('lastName')}>{errors.lastName}</ErrorText>
              </div>
            </div>
          </div>

          <fieldset aria-describedby={`${id}-contact-help${errors.contact ? ` ${errorId('contact')}` : ''}`}>
            <legend className={labelClass}>Contact information (at least one required)</legend>
            <p id={`${id}-contact-help`} className={helperClass}>Enter the email address or phone number associated with your Ring Society interactions, if applicable. Providing a phone number here will not enroll you in text messages.</p>
            <div className="mt-4 grid gap-6 sm:grid-cols-2">
              <div>
                <label htmlFor={`${id}-email`} className={labelClass}>Email address</label>
                <input id={`${id}-email`} name="email" type="email" value={values.email} onChange={(event) => setValue('email', event.target.value)} maxLength={254} autoComplete="email" aria-invalid={!!(errors.contact || errors.email)} aria-describedby={`${id}-contact-help${errors.contact ? ` ${errorId('contact')}` : ''}${errors.email ? ` ${errorId('email')}` : ''}`} className={inputClass} />
                <ErrorText id={errorId('email')}>{errors.email}</ErrorText>
              </div>
              <div>
                <label htmlFor={`${id}-phone`} className={labelClass}>Phone number</label>
                <input id={`${id}-phone`} name="phone" type="tel" value={values.phone} onChange={(event) => setValue('phone', event.target.value)} maxLength={40} autoComplete="tel" aria-invalid={!!errors.contact} aria-describedby={`${id}-contact-help${errors.contact ? ` ${errorId('contact')}` : ''}`} className={inputClass} />
              </div>
            </div>
            <ErrorText id={errorId('contact')}>{errors.contact}</ErrorText>
          </fieldset>

          <div>
            <label htmlFor={`${id}-mailingAddress`} className={labelClass}>Mailing address (optional)</label>
            <p id={`${id}-address-help`} className={helperClass}>Recommended for a direct-mail or enrichment opt-out: enter the postal address associated with the information you want us to locate.</p>
            <textarea id={`${id}-mailingAddress`} name="mailingAddress" value={values.mailingAddress} onChange={(event) => setValue('mailingAddress', event.target.value)} rows={3} maxLength={300} autoComplete="street-address" aria-describedby={`${id}-address-help`} className={`${inputClass} resize-y`} />
          </div>

          <div>
            <label htmlFor={`${id}-stateOfResidence`} className={labelClass}>State or territory of residence (required)</label>
            <p id={`${id}-state-help`} className={helperClass}>This helps us process your request under applicable law.</p>
            <input id={`${id}-stateOfResidence`} name="stateOfResidence" value={values.stateOfResidence} onChange={(event) => setValue('stateOfResidence', event.target.value)} required maxLength={100} autoComplete="address-level1" aria-invalid={!!errors.stateOfResidence} aria-describedby={`${id}-state-help${errors.stateOfResidence ? ` ${errorId('stateOfResidence')}` : ''}`} className={inputClass} />
            <ErrorText id={errorId('stateOfResidence')}>{errors.stateOfResidence}</ErrorText>
          </div>

          <div>
            <label htmlFor={`${id}-additionalInformation`} className={labelClass}>Additional information (optional)</label>
            <p id={`${id}-details-help`} className={helperClass}>Tell us anything that will help us locate your information or understand your request. Do not include Social Security numbers, passwords, financial-account numbers, or other sensitive information.</p>
            <textarea id={`${id}-additionalInformation`} name="additionalInformation" value={values.additionalInformation} onChange={(event) => setValue('additionalInformation', event.target.value)} rows={5} maxLength={2000} aria-describedby={`${id}-details-help`} className={`${inputClass} resize-y`} />
          </div>

          <div>
            <label className="flex items-start gap-3 text-[14px] font-semibold leading-[1.5] text-[#173d2c]">
              <input name="authorizedAgent" type="checkbox" checked={values.authorizedAgent} onChange={(event) => setValue('authorizedAgent', event.target.checked)} className={checkboxClass} />
              <span>I am submitting this request for someone else.</span>
            </label>
            <p className={`${helperClass} ml-7`}>We may request proof of your authority and, where permitted, verify the person’s identity directly.</p>
          </div>
          {values.authorizedAgent && (
            <fieldset aria-describedby={`${id}-agent-help${errors.agentContact ? ` ${errorId('agentContact')}` : ''}`}>
              <legend className={labelClass}>Authorized agent information</legend>
              <p id={`${id}-agent-help`} className={helperClass}>Provide your name and at least one way to contact you. Enter the other person’s name in the name fields above.</p>
              <div className="mt-4 flex flex-col gap-6">
                <div>
                  <label htmlFor={`${id}-agentName`} className={labelClass}>Agent name (required)</label>
                  <input id={`${id}-agentName`} name="agentName" value={values.agentName} onChange={(event) => setValue('agentName', event.target.value)} required maxLength={200} aria-invalid={!!errors.agentName} aria-describedby={errors.agentName ? errorId('agentName') : undefined} className={inputClass} />
                  <ErrorText id={errorId('agentName')}>{errors.agentName}</ErrorText>
                </div>
                <label className="flex items-start gap-3 text-[14px] leading-[1.5] text-[#303a33]">
                  <input name="agentUsePrimaryContact" type="checkbox" checked={values.agentUsePrimaryContact} onChange={(event) => setValue('agentUsePrimaryContact', event.target.checked)} className={checkboxClass} />
                  <span>Use the contact information above to contact me as the authorized agent.</span>
                </label>
                {!values.agentUsePrimaryContact && <div className="grid gap-6 sm:grid-cols-2">
                  <div>
                    <label htmlFor={`${id}-agentEmail`} className={labelClass}>Agent email address</label>
                    <input id={`${id}-agentEmail`} name="agentEmail" type="email" value={values.agentEmail} onChange={(event) => setValue('agentEmail', event.target.value)} maxLength={254} aria-invalid={!!(errors.agentContact || errors.agentEmail)} aria-describedby={`${id}-agent-help${errors.agentContact ? ` ${errorId('agentContact')}` : ''}${errors.agentEmail ? ` ${errorId('agentEmail')}` : ''}`} className={inputClass} />
                    <ErrorText id={errorId('agentEmail')}>{errors.agentEmail}</ErrorText>
                  </div>
                  <div>
                    <label htmlFor={`${id}-agentPhone`} className={labelClass}>Agent phone number</label>
                    <input id={`${id}-agentPhone`} name="agentPhone" type="tel" value={values.agentPhone} onChange={(event) => setValue('agentPhone', event.target.value)} maxLength={40} aria-invalid={!!errors.agentContact} aria-describedby={`${id}-agent-help${errors.agentContact ? ` ${errorId('agentContact')}` : ''}`} className={inputClass} />
                  </div>
                </div>}
                <ErrorText id={errorId('agentContact')}>{errors.agentContact}</ErrorText>
              </div>
            </fieldset>
          )}

          {isAppeal && (
            <div>
              <label htmlFor={`${id}-priorRequestReference`} className={labelClass}>Prior request reference or decision date (required for appeals)</label>
              <input id={`${id}-priorRequestReference`} name="priorRequestReference" value={values.priorRequestReference} onChange={(event) => setValue('priorRequestReference', event.target.value)} required maxLength={200} aria-invalid={!!errors.priorRequestReference} aria-describedby={errors.priorRequestReference ? errorId('priorRequestReference') : undefined} className={inputClass} />
              <ErrorText id={errorId('priorRequestReference')}>{errors.priorRequestReference}</ErrorText>
            </div>
          )}

          <div>
            <label className="flex items-start gap-3 text-[14px] leading-[1.5] text-[#303a33]">
              <input name="acknowledgment" type="checkbox" checked={values.acknowledgment} onChange={(event) => setValue('acknowledgment', event.target.checked)} required aria-invalid={!!errors.acknowledgment} aria-describedby={errors.acknowledgment ? errorId('acknowledgment') : undefined} className={checkboxClass} />
              <span>I confirm that the information I provided is accurate and that I am the person making this request, or I am authorized to make it for that person. (required)</span>
            </label>
            <ErrorText id={errorId('acknowledgment')}>{errors.acknowledgment}</ErrorText>
          </div>
          <SolidButton disabled={status === 'sending'} className="w-full">{status === 'sending' ? 'Submitting…' : 'Submit Privacy Request'}</SolidButton>
        </div>
      </fieldset>
      {status === 'sending' && <p role="status" className={`${helperClass} mt-4`}>Submitting your request…</p>}
      {status === 'error' && <p role="alert" className="mt-4 text-[14px] leading-[1.5] text-[#9b3131]">{submissionError} <a href="/privacy-choices" className="underline underline-offset-2">Privacy Choices</a></p>}
    </form>
  )
}
