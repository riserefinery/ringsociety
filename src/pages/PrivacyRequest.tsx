import PageHeader from '../components/PageHeader'
import PrivacyRequestForm from '../components/PrivacyRequestForm'
import { serif } from '../components/ui'

// An inline, decorative background avoids loading a third-party image on this page.
const headerImage = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#183b2b"/><stop offset=".5" stop-color="#315847"/><stop offset="1" stop-color="#102d1f"/></linearGradient></defs><rect width="1600" height="600" fill="url(#g)"/></svg>')}`

/** Kept separate from Contact and lead capture; routing is integrated independently. */
export default function PrivacyRequest() {
  return (
    <>
      <PageHeader
        eyebrow="Your Privacy"
        title="Submit a Privacy Request"
        subtitle="Tell us how you would like us to handle your personal information."
        image={headerImage}
        fullBleedDesktop
      />
      <section className="mx-auto grid w-full max-w-[1440px] gap-12 px-5 py-16 md:grid-cols-[0.82fr_1.18fr] md:gap-24 md:px-10 md:py-24">
        <div>
          <h2 className="text-[34px] leading-[1.12] tracking-[-0.6px] text-[#173d2c] md:text-[48px]" style={{ fontFamily: serif }}>Your information, your choices.</h2>
          <p className="body-copy mt-7 max-w-[430px] text-[#626262]">
            You do not need an account to make a request. Please provide only the information needed for us to locate and process it.
          </p>
          <p className="body-copy mt-5 max-w-[430px] text-[#626262]">
            We may contact you to verify your identity or authority. Learn more about your options and other ways to submit a request in our{' '}
            <a href="/privacy-choices" className="text-[#173d2c] underline underline-offset-4">Privacy Choices</a>.
          </p>
        </div>
        <div className="rounded-lg px-6 py-10 md:px-12 md:py-14" style={{ background: 'var(--cream)' }}>
          <h2 className="text-[11px] font-semibold uppercase tracking-[1.8px] text-[#173d2c]">Privacy request</h2>
          <p className="body-copy mt-4 max-w-[520px] text-[#626262]">Select the choices that apply and share the details needed to respond.</p>
          <PrivacyRequestForm className="mt-10" />
        </div>
      </section>
    </>
  )
}
