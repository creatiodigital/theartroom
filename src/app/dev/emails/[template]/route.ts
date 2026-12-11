import { EMAIL_BRAND } from '@/lib/emails/brand'
import { renderEmailLayout } from '@/lib/emails/layout'
import { emailButton, emailHeading, emailParagraph } from '@/lib/emails/components'
import { renderAdminCriticalAlertEmail } from '@/lib/emails/adminCriticalAlert'
import { renderArtistPayoutEmail } from '@/lib/emails/artistPayout'
import { renderAuthorizationExpiryWarningEmail } from '@/lib/emails/authorizationExpiryWarning'
import { renderOrderPlacedEmail } from '@/lib/emails/orderPlaced'
import { renderCartOrderPlacedEmail } from '@/lib/emails/cartOrderPlaced'
import { renderOrderInProductionEmail } from '@/lib/emails/orderInProduction'
import { renderOrderShippedEmail } from '@/lib/emails/orderShipped'
import { renderOrderDeliveredEmail } from '@/lib/emails/orderDelivered'
import { renderRefundIssuedEmail } from '@/lib/emails/refundIssued'
import { renderOrderCanceledEmail } from '@/lib/emails/orderCanceled'
import { renderInquiryAdminNotificationEmail } from '@/lib/emails/inquiryAdminNotification'
import { renderInquiryUserConfirmationEmail } from '@/lib/emails/inquiryUserConfirmation'
import { renderAdminOrderNotificationEmail } from '@/lib/emails/adminOrderNotification'
import { renderAdminCartOrderNotificationEmail } from '@/lib/emails/adminCartOrderNotification'
import { renderAdminOrderCanceledEmail } from '@/lib/emails/adminOrderCanceled'
import { renderLoginCodeEmail } from '@/lib/emails/loginCode'
import { renderForgotPasswordEmail } from '@/lib/emails/forgotPassword'
import { renderArtistInviteEmail, renderArtistSetPasswordEmail } from '@/lib/emails/artistInvite'
import { renderIssueEmail } from '@/lib/emails/newsletterIssue'
import {
  renderNewsletterConfirmEmail,
  renderNewsletterWelcomeEmail,
} from '@/lib/emails/newsletterSignup'

// Dev-only preview of branded emails with SAMPLE data (no DB, no real send).
// 404 in production so it never ships to buyers.
function sampleHtml(): string {
  const body =
    emailHeading('Thank you, Jane') +
    emailParagraph(
      "Your order is confirmed. We'll begin printing shortly — your invoice will follow once it's in production.",
    ) +
    emailButton('View your order', 'https://theartroom.gallery/account/orders')
  return renderEmailLayout({ preheader: 'Your order is confirmed', bodyHtml: body })
}

// The newsletter's samples (docs/newsletter).
const SAMPLE_SHOW = {
  title: 'Sample Exhibition',
  artist: 'John Doe',
  dates: 'December 1, 2026 – January 15, 2027',
  imageUrl: `${EMAIL_BRAND.siteUrl}/email/monogram@2x.png`,
  href: '/exhibitions',
}
const SAMPLE_UNSUBSCRIBE = `${EMAIL_BRAND.siteUrl}/newsletter/unsubscribe?token=sample`

const TEMPLATES: Record<string, () => string> = {
  sample: sampleHtml,
  'admin-critical-alert': () =>
    renderAdminCriticalAlertEmail({
      title: 'Order row missing after charge',
      problem: 'createPrintOrderFromPaymentIntent threw: P2002 unique constraint …\n  at line 247',
      paymentIntentId: 'pi_3Example',
      context: { buyerEmail: 'jane@example.com', amount: '€229.90' },
      whatToDo: [
        'Check Stripe for the captured PaymentIntent',
        'Manually create the order row from admin',
        'Verify the buyer received confirmation',
      ],
    }).html,
  'authorization-expiry': () =>
    renderAuthorizationExpiryWarningEmail({
      ordersUrl: 'https://theartroom.gallery/admin/orders',
      orders: [
        {
          orderRef: 'AD81E642',
          buyerName: 'Jane Smith',
          totalCents: 22990,
          currency: 'eur',
          days: 5,
          daysLeft: 2,
          lapsed: false,
        },
        {
          orderRef: 'B71C0F3A',
          buyerName: 'John Doe',
          totalCents: 31100,
          currency: 'eur',
          days: 8,
          daysLeft: 0,
          lapsed: true,
        },
      ],
    }).html,
  'artist-payout': () =>
    renderArtistPayoutEmail({
      to: 'artist@example.com',
      artistFirstName: 'John',
      artworkTitle: 'Puerta Verde',
      amountCents: 12500,
      currency: 'eur',
      transferId: 'tr_Example',
    }).html,
  'order-placed': () =>
    renderOrderPlacedEmail({
      to: 'jane@example.com',
      buyerName: 'Jane Smith',
      artistName: 'John Doe',
      orderId: 'cld4b8e1a905c7',
      artworkTitle: 'Puerta Verde',
      specs: [
        { label: 'Edition', value: 'Limited Edition · Medium' },
        { label: 'Print type', value: 'Giclée fine-art print' },
        { label: 'Paper', value: 'Hahnemühle Photo Rag 308gsm' },
        { label: 'Size', value: '59.4 × 42.0 cm (23.4 × 16.5 in)' },
        { label: 'Format', value: 'Framed' },
        { label: 'Frame', value: 'Black ash' },
        { label: 'Glass', value: 'Anti-reflective' },
        { label: 'Border', value: '3.0 cm (1.2 in)' },
      ],
      itemTotalCents: 17500,
      shippingCents: 1500,
      vatCents: 3990,
      vatLabel: 'VAT (Spain 21%)',
      totalCents: 22990,
      currency: 'eur',
      shippingCountryCode: 'ES',
    }).html,
  'cart-order-placed': () =>
    renderCartOrderPlacedEmail({
      to: 'jane@example.com',
      buyerName: 'Jane Smith',
      orderId: 'clr7f3a9c2e1b8d',
      lines: [
        {
          artworkTitle: 'Puerta Verde',
          artistName: 'John Doe',
          quantity: 2,
          lineTotalCents: 42000,
          specs: [
            { label: 'Edition', value: 'Limited Edition · Medium' },
            { label: 'Print type', value: 'Giclée fine-art print' },
            { label: 'Paper', value: 'Hahnemühle Photo Rag 308gsm' },
            { label: 'Size', value: '59.4 × 42.0 cm (23.4 × 16.5 in)' },
            { label: 'Format', value: 'Framed' },
            { label: 'Frame', value: 'Natural oak' },
            { label: 'Glass', value: 'Anti-reflective' },
          ],
        },
        {
          artworkTitle: 'Landscape and River',
          artistName: 'John Doe',
          quantity: 1,
          lineTotalCents: 28000,
          specs: [
            { label: 'Edition', value: 'Open Edition' },
            { label: 'Print type', value: 'Giclée fine-art print' },
            { label: 'Paper', value: 'Photo Rag Baryta 315gsm' },
            { label: 'Size', value: '42.0 × 29.7 cm (16.5 × 11.7 in)' },
            { label: 'Format', value: 'Print only' },
            { label: 'Border', value: '2.0 cm (0.8 in)' },
          ],
        },
      ],
      subtotalCents: 70000,
      shippingCents: 2000,
      vatCents: 15120,
      vatLabel: 'VAT (Spain 21%)',
      totalCents: 87120,
      currency: 'eur',
      shippingCountryCode: 'ES',
    }).html,
  'order-in-production': () =>
    renderOrderInProductionEmail({
      to: 'jane@example.com',
      buyerName: 'Jane Smith',
      artistName: 'John Doe',
      artworkTitle: 'Puerta Verde',
      orderId: 'cld4b8e1a905c7',
      editions: [{ artworkTitle: 'Puerta Verde', number: 3, editionSize: 45 }],
    }).html,
  'order-shipped': () =>
    renderOrderShippedEmail({
      to: 'jane@example.com',
      buyerName: 'Jane Smith',
      artistName: 'John Doe',
      artworkTitle: 'Puerta Verde',
      orderId: 'cld4b8e1a905c7',
      trackingUrl: 'https://tracking.example.com/XYZ',
      editions: [{ artworkTitle: 'Puerta Verde', number: 3, editionSize: 45 }],
    }).html,
  // Open-edition twin: no copy number exists, so no edition row may appear.
  'order-shipped-open': () =>
    renderOrderShippedEmail({
      to: 'jane@example.com',
      buyerName: 'Jane Smith',
      artistName: 'John Doe',
      artworkTitle: 'Puerta Verde',
      orderId: 'cld4b8e1a905c7',
      trackingUrl: 'https://tracking.example.com/XYZ',
    }).html,
  'order-delivered': () =>
    renderOrderDeliveredEmail({
      to: 'jane@example.com',
      buyerName: 'Jane Smith',
      artistName: 'John Doe',
      artworkTitle: 'Puerta Verde',
      orderId: 'cld4b8e1a905c7',
      editions: [{ artworkTitle: 'Puerta Verde', number: 3, editionSize: 45 }],
    }).html,
  'order-delivered-open': () =>
    renderOrderDeliveredEmail({
      to: 'jane@example.com',
      buyerName: 'Jane Smith',
      artistName: 'John Doe',
      artworkTitle: 'Puerta Verde',
      orderId: 'cld4b8e1a905c7',
    }).html,
  'refund-issued': () =>
    renderRefundIssuedEmail({
      to: 'jane@example.com',
      buyerName: 'Jane Smith',
      orderId: 'cld4b8e1a905c7',
      amountCents: 22990,
      currency: 'eur',
    }).html,
  'order-canceled': () =>
    renderOrderCanceledEmail({
      to: 'jane@example.com',
      buyerName: 'Jane Smith',
      artistName: 'John Doe',
      artworkTitle: 'Puerta Verde',
      orderId: 'cld4b8e1a905c7',
      paymentStatus: 'refunded',
    }).html,
  'inquiry-admin': () =>
    renderInquiryAdminNotificationEmail({
      fullName: 'Jane Smith',
      email: 'jane@example.com',
      phone: '+34 600 000 000',
      message: 'Is this piece still available, and can it ship framed?',
      artworkTitle: 'Puerta Verde',
      artworkArtist: 'John Doe',
      artworkSlug: 'puerta-verde',
    }).html,
  'inquiry-user': () =>
    renderInquiryUserConfirmationEmail({
      fullName: 'Jane Smith',
      email: 'jane@example.com',
      message: 'Is this piece still available, and can it ship framed?',
      artworkTitle: 'Puerta Verde',
      artworkArtist: 'John Doe',
    }).html,
  'admin-order': () =>
    renderAdminOrderNotificationEmail({
      orderId: 'cld4b8e1a905c7',
      artworkTitle: 'Puerta Verde',
      artistName: 'John Doe',
      buyerName: 'Jane Smith',
      buyerEmail: 'jane@example.com',
      shippingAddress: {
        line1: '123 Main St',
        line2: '',
        city: 'Madrid',
        state: '',
        postalCode: '28001',
        country: 'Spain',
        phone: '',
      },
      totalCents: 22990,
      currency: 'eur',
      skuAttributes: {
        'Print type': 'Giclée',
        Paper: 'Hahnemühle Photo Rag',
        Size: '59.4 × 42.0 cm',
        Frame: 'Black ash',
      },
      adminOrderUrl: 'https://theartroom.gallery/admin/orders/cld4b8e1a905c7',
    }).html,
  'admin-cart-order': () =>
    renderAdminCartOrderNotificationEmail({
      orderId: 'cld4b8e1a905c7',
      buyerName: 'Jane Smith',
      buyerEmail: 'jane@example.com',
      shippingAddress: {
        line1: '123 Main St',
        line2: '',
        city: 'Madrid',
        state: '',
        postalCode: '28001',
        country: 'Spain',
        phone: '',
      },
      totalCents: 22990,
      currency: 'eur',
      adminOrderUrl: 'https://theartroom.gallery/admin/orders/cld4b8e1a905c7',
      lines: [
        {
          artworkTitle: 'Puerta Verde',
          artistName: 'John Doe',
          quantity: 1,
          skuAttributes: {
            'Print type': 'Giclée',
            Paper: 'Hahnemühle Photo Rag',
            Size: '59.4 × 42.0 cm',
            Frame: 'Black ash',
          },
        },
        {
          artworkTitle: 'Landscape and River',
          artistName: 'John Doe',
          quantity: 2,
          skuAttributes: {
            'Print type': 'Giclée',
            Paper: 'Photo Rag Baryta 315gsm',
            Size: '42.0 × 29.7 cm',
            Frame: 'Natural oak',
          },
        },
      ],
    }).html,
  'admin-order-canceled': () =>
    renderAdminOrderCanceledEmail({
      orderId: 'cld4b8e1a905c7',
      artworkTitle: 'Puerta Verde',
      artistName: 'John Doe',
      buyerName: 'Jane Smith',
      buyerEmail: 'jane@example.com',
      paymentStatus: 'succeeded',
      totalCents: 22990,
      currency: 'eur',
      adminOrderUrl: 'https://theartroom.gallery/admin/orders/cld4b8e1a905c7',
    }).html,
  'newsletter-confirm': () =>
    renderNewsletterConfirmEmail({
      confirmUrl: `${EMAIL_BRAND.siteUrl}/newsletter/confirm?token=sample`,
    }).html,
  'newsletter-welcome': () =>
    renderNewsletterWelcomeEmail({
      exhibitions: [SAMPLE_SHOW],
      unsubscribeUrl: SAMPLE_UNSUBSCRIBE,
    }).html,
  'newsletter-issue': () =>
    renderIssueEmail({
      subject: 'A new exhibition',
      preheader: 'Sample Exhibition, by John Doe.',
      startedFrom: 'exhibition',
      blocks: [
        { id: '1', type: 'exhibition', facts: SAMPLE_SHOW },
        { id: '2', type: 'text', html: '<p>Some <strong>words</strong> about the show.</p>' },
        {
          id: '3',
          type: 'works',
          facts: ['First work', 'Second work', 'Third work'].map((title, i) => ({
            id: String(i),
            title,
            imageUrl: SAMPLE_SHOW.imageUrl,
            href: '/prints',
          })),
        },
      ],
      unsubscribeUrl: SAMPLE_UNSUBSCRIBE,
      browserUrl: `${EMAIL_BRAND.siteUrl}/newsletter/sample`,
    }).html,
  'login-code': () => renderLoginCodeEmail({ code: '482913' }).html,
  'forgot-password': () =>
    renderForgotPasswordEmail({
      name: 'Jane Smith',
      resetUrl: 'https://theartroom.gallery/reset?token=sample',
    }).html,
  'artist-invite': () =>
    renderArtistInviteEmail({
      name: 'John Doe',
      email: 'john@example.com',
      tempPassword: 'Temp-7Q2K9',
      loginUrl: 'https://theartroom.gallery/login',
    }).html,
  'artist-set-password': () =>
    renderArtistSetPasswordEmail({
      name: 'John Doe',
      setPasswordUrl: 'https://theartroom.gallery/reset-password?token=sample',
      loginUrl: 'https://theartroom.gallery/login',
      hours: 72,
    }).html,
}

export async function GET(req: Request, ctx: { params: Promise<{ template: string }> }) {
  if (process.env.NODE_ENV === 'production') {
    return new Response('Not found', { status: 404 })
  }
  const { template } = await ctx.params
  const render = TEMPLATES[template]
  if (!render) return new Response('Unknown template', { status: 404 })
  // Real emails reference the marks at the deployed absolute URL. Locally those
  // PNGs aren't on the prod domain yet, so rewrite the base to this request's
  // origin (where /email/*.png is served) so the preview shows the marks.
  const origin = new URL(req.url).origin
  const html = render().split(EMAIL_BRAND.siteUrl).join(origin)
  return new Response(html, {
    headers: { 'content-type': 'text/html; charset=utf-8' },
  })
}
