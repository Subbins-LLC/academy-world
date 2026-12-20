// Stripe Payment Links for the Academy World subscription (pure; unit-tested).

/**
 * Card payment for the Academy World subscription: a Stripe-hosted Payment Link (Stripe takes and stores the card;
 * no card data or Stripe key ever touches Academy World). The academy id travels as client_reference_id so Subbins
 * matches each subscription to its academy in Stripe; activation stays a manual step by Subbins.
 */
export function stripeCheckoutUrl(currency: string, academyId: string, email: string | null | undefined, links: { usd?: string; krw?: string } = {
  usd: import.meta.env?.VITE_STRIPE_LINK_USD as string | undefined,
  krw: import.meta.env?.VITE_STRIPE_LINK_KRW as string | undefined,
}): string | null {
  return withReference(currency === 'KRW' ? links.krw : links.usd, academyId, email)
}

/** The shared demo's checkout: Stripe TEST mode (card 4242 4242 4242 4242), so judges can try the whole flow and
 *  nobody can buy a live subscription from the demo. */
export function stripeTestCheckoutUrl(currency: string, academyId: string, links: { usd?: string; krw?: string } = {
  usd: import.meta.env?.VITE_STRIPE_TEST_LINK_USD as string | undefined,
  krw: import.meta.env?.VITE_STRIPE_TEST_LINK_KRW as string | undefined,
}): string | null {
  const url = withReference(currency === 'KRW' ? links.krw : links.usd, academyId, null)
  return url && /^https:\/\/buy\.stripe\.com\/test_/.test(url) ? url : null
}

function withReference(base: string | undefined, academyId: string, email: string | null | undefined): string | null {
  if (!base || !/^https:\/\/(buy|checkout)\.stripe\.com\//.test(base)) return null
  const u = new URL(base)
  u.searchParams.set('client_reference_id', academyId.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 200))
  if (email) u.searchParams.set('prefilled_email', email)
  return u.toString()
}

