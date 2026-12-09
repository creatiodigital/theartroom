# Send as a gift

**Status: ON HOLD — to be implemented later. Do NOT build, migrate or change code for this yet.**
Owner, 2026-12-07: "I need to think about it before implementing." This file keeps what was agreed so far and
the open points. Wait for the owner to approve it and give a build order.

Design canvas (drawings, source of truth): https://claude.ai/code/artifact/eb62e0c3-4945-4597-acde-4148065eda2c
Branch when it starts: `feat/AR-197-add-gift-option`.

## Agreed so far (owner, 2026-12-07)

- **One choice, at checkout only.** A "This is a gift" checkbox at the top of checkout step 1. No gift buttons on
  print cards, artwork pages, the wizard or the cart. Unticked = today's checkout, unchanged.
- **The whole cart** goes to the one recipient. Two recipients = two orders.
- **No modal.** When ticked, step 1 shows: *Your details* (buyer: name, email, **billing address**), *Who it's for*
  (recipient: name, phone for the courier, address), *Your note* (message ≤ 300 characters, "Sign it as"), and
  "Should they know it's coming?": *Keep it a surprise* (default) or *Tell them when it ships* (asks their email).
- **The buyer is responsible for everything**: Stripe receipt, invoice and credit notes (buyer billing address),
  every order email, changes, cancellations, refunds. The recipient's details are used only for delivery.
- **No price anywhere the recipient sees.**
- **The letter.** TPS accepts a personalised letter, so a gift order uses a **gift version of the gallery letter**
  (to the recipient: "Dear Ana", the buyer's note, the signature, a short gallery paragraph, the work and edition)
  instead of the usual one. No extra charge: it is the letter the €6 supplement already covers.
- **Recipient email** (only if *Tell them*): one email when the parcel ships, with tracking, never the price.
- **Promotion: evergreen, never Christmas.** A "Send as a gift" band on the homepage and on the Prints page
  (dark band, framed print, the note card with a flat red ribbon on its left and bottom edges). The bands only
  explain and link to Prints; they carry no state. Plain international English (no "flat", no slang).
- **Admin › Sales › Gifting**: an on/off switch for everything (bands, checkbox, and the server refuses new gift
  payments), and editable texts. The existing "Gift orders" page (off-platform gallery gifts) is renamed
  "Gallery gifts" to avoid confusion.
- **Admin order detail**: a Gift badge, buyer and recipient side by side, and in *For TPS placement* a
  "Letter: use the gift letter" block with Copy buttons (Dear / Message / Signed / whole letter).

## Logic notes for later (proposal, not approved)

- `PrintOrder` gains: `isGift`, `giftMessage`, `giftFrom`, `notifyRecipient`, `recipientEmail?`, `billingAddress?`.
  Invoices use `billingAddress` when set, else `shippingAddress`. Stripe: `receipt_email` = buyer, `shipping` = recipient.
- Today `buyerName` / `buyerEmail` are copied from the shipping address form, and `TpsPlacement.tsx` prints
  `order.buyerName` as the recipient. For gifts the TPS "Ship to" must be the recipient.
- Kill switch: `SiteSettings.giftingEnabled`, read per request like `purchasesPaused`, **fails closed** (off on a read
  error). `createCartPaymentIntent` refuses `isGift` when off. Paid gift orders still ship as gifts.

## Open points (the owner is thinking about these)

1. **How a recipient with a problem reaches the gallery**: a contact line with the order reference on the letter,
   or the buyer stays the only contact (simpler).
2. **Damage, refunds, failed deliveries** (not home, not collected, refused, wrong address): proposal was
   recipient → gallery → TPS for damage (reprint by default, buyer informed), buyer chooses reship (pays shipping)
   or partial refund when delivery fails; refunds always to the buyer.
3. **Customs duties outside the EU** (UK, US, Switzerland, Japan, Norway): a checkout notice, or EU-only gifts at first.
4. Letter size and fonts available at TPS.
5. Terms of sale: a "Gifts" paragraph.
6. Still to draw: the Review step (letter preview + Edit) and the order confirmation page/email for gifts.
