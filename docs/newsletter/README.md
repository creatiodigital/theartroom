# Newsletter: subscribe, subscribers, sending (owner, 2026-12-11)

**Status: designs approved by the owner (2026-12-11: "Agree with all"), ready to build N1–N7.** A small feature on its own, before the
unique-pieces work (owner: "I won't mix both"). Spec by Claude Design; Claude Code builds N1–N7 in order, writes
Built notes at the end and questions as Q-N…. Designs: canvas page **Newsletter** (link below), copies in `designs/`.

## What it is for (owner)
1. Tell subscribers about **new artists and new exhibitions**.
2. Very special announcements.
3. Bring people closer to the gallery ("get involved").

**Promise to subscribers, everywhere:** "New exhibitions and artists only. No marketing, ever." The owner sends only
what that promise covers. One email address, nothing else asked.

## Decisions (Claude Design, for the owner to confirm with the designs)

**An HTML email, not a PDF.** A PDF attachment lands in spam more often, opens badly on phones, has no working links
and can't carry a per-person unsubscribe. Each issue is a plain, elegant HTML email (the site's email style), plus
the same issue as a web page on the site (`/newsletter/{slug}`, "View in your browser"), which is also the public
archive and can be shared. Claude Design drafts and designs issues with the owner; Claude Code builds the blocks and
can prefill an issue from an exhibition or artist already on the site.

**The site's database is the list; Resend only delivers.** Subscribers live in our own table (the admin section reads
and deletes from it), and each issue is sent with Resend's batch API (today's Resend account and setup), one message
per subscriber, each with its own unsubscribe link and one-click headers. Not Resend Broadcasts / Contacts: that
would keep a second copy of the list in sync with ours. (If the list ever passes about 5,000 people, revisit.)
Newsletter tracking is **off**: no open pixels, no rewritten links (privacy first; nothing to explain in the cookie
banner). The admin sees only "Sent to 412 · 3 failed".

**Double opt-in.** Typing an address only sends a confirmation email; nobody is on the list until they click it. This
proves consent (GDPR / Spanish LSSI, the AEPD's expectation) and is also the strongest filter against robots.

## N1 · Data
Table `NewsletterSubscriber` (ask before the migration, as always):
`id`, `email` (unique, lowercased, trimmed), `status` (`pending` | `subscribed` | `unsubscribed`), `source` (`footer` |
other fixed values), `consentText` (the exact words shown next to the form, versioned constant), `createdAt`,
`confirmedAt?`, `unsubscribedAt?`, `token` (random, 32 bytes, for confirm and unsubscribe links; never the id),
`lastSentAt?`, `unsubscribeMethod?` (`page` | `one_click`), `unsubscribedFromIssueId?` (N7). **Nothing else**: no name, no IP, no user agent, no location.
Table `NewsletterIssue`: `id`, `slug`, `subject`, `preheader`, `blocks` (JSON, the editor's blocks), `status` (`draft` |
`sending` | `sent`), `sentAt?`, `sentCount`, `failedCount`, `createdBy`, `updatedAt`. Table `NewsletterDelivery`
(`issueId`, `subscriberId`, `status`, `resendId?`, `error?`) so a send can resume after a failure and never sends twice.

Retention (put in the privacy policy, N6): `pending` rows not confirmed within 7 days are **deleted** (a daily job);
an `unsubscribed` row keeps only what's needed to honor it for 30 days, then is deleted. Deleting a subscriber in the
admin removes the row at once (and its delivery rows).

## N2 · Subscribe (footer), confirm, unsubscribe
**Footer** (`components/ui/Footer`): the networks move up **under the email**, inside the brand block, and lose
their own band (owner, 2026-12-11). Then a new Newsletter band **after the brand (logo, line, email, networks)**, with
the hairlines the footer already uses between parts. Also (owner, 2026-12-11): the © line becomes only **© {year}
The Art Room**, keeping the hairline above it (owner); and the **Sizes in cm | in** row leaves the footer too (owner,
2026-12-11: "too much info on that footer"; `docs/public-redesign/units.md` updated); the company's legal details leave the footer. Spanish law (LSSI art. 10) still requires
them to be easy to find on the site: before removing them, Claude Code checks that the Terms and conditions page
(CMS content) shows the company name, NIF, address, registry data and email; if not, they are added there first
(Q-N5). Design: `footer-subscribe.dc.html` (desktop, phone, states).
- A small caps label **NEWSLETTER** (Lato 12 px, .12em, gray, as the networks' labels).
- Title **New exhibitions and artists, in your inbox.** (EB Garamond, 30 px desktop, 26 px phone).
- Line **Only that, and the occasional special announcement. No marketing, ever.**
- One email field (placeholder "Your email address", visually hidden label "Email") and a black square **SUBSCRIBE**
  button (Lato 12 px caps, .12em, 46 px high, square corners); side by side on desktop, stacked full width on phones.
- Under it, with 24 px of space below the button (owner: it sat too close), 13 px gray: **We'll email you a link to confirm. Unsubscribe in one click, any time.** No link here: the footer's
  legal row, right below, already has **Privacy policy** (owner, 2026-12-11: two Privacy policy links "is not good").
- **iPhone and touch** (owner, 2026-12-11: "make it easy to tap"): every footer link (networks, legal links) and the button get at least 44
  × 44 px tap areas (`@media (pointer: coarse)` or the phone breakpoint, as the site already does); the email field's
  text is **16 px** everywhere, because iOS Safari zooms the page into any field under 16 px; the field uses
  `type="email"`, `autocomplete="email"`, `inputmode="email"`, `autocapitalize="off"`, `enterkeyhint="send"`, so the
  iPhone shows the @ keyboard, offers the saved address and submits from the keyboard.
- After submitting, the form is replaced in place by **Check your inbox** / "We've sent a link to {email}. Click it to
  confirm." An address already subscribed gets **You're already subscribed** / "We'll write to {email} when there's a new
  exhibition or artist." and no email (owner, 2026-12-11; before, it got the same answer as everyone).
- Invalid address: under the field, "Please enter a valid email address." No other errors are shown; server
  failures read "Something went wrong. Please try again."
- No checkbox: the form's only purpose is the newsletter and its words say so (consent = the submit + the click in the
  confirmation email). Q-N1 for the owner's lawyer.

**Confirmation email** (fixed, from `The Art Room <contact@theartroom.gallery>` or Q-N2): subject **Confirm your
subscription**; body "Please confirm that you'd like to hear about new exhibitions and artists at The Art Room."
black button **Confirm subscription**, "If you didn't ask for this, ignore this email and you won't hear from us."
Link valid 7 days.

**Pages** (public, the legal-page template, square corners): `/newsletter/confirm?token=` → **You're subscribed**
("Thank you. We'll write when there's a new exhibition or artist.", **→ See current exhibitions**);
`/newsletter/unsubscribe?token=` → shows the address and one black button **Unsubscribe**; after it, **You're
unsubscribed**: "You won't receive any more emails from us." / "Thank you for following the gallery. Our exhibitions
stay open, whenever you'd like to visit." / **→ See current exhibitions**, and in small gray "Changed your mind?
**Subscribe again**" (sends a new confirmation). A plain goodbye, nothing more (owner: "nothing kitsch"): no images,
no "we'll miss you", no survey, no offer. An expired or unknown token: "This link has expired." with the footer form's message. The unsubscribe
page never needs a login. Design: `newsletter-pages.dc.html`.

**Welcome email** right after confirming (purpose 3): subject **Welcome to The Art Room**, one short paragraph and the
current exhibitions (up to 3 cards, the issue's exhibition block). Sent once.

## N3 · Unsubscribe at all times (owner: "easily… AT ALL TIMES")
- Every newsletter and the welcome email carry, per subscriber: the headers `List-Unsubscribe:
  <https://theartroom.gallery/api/newsletter/unsubscribe?token=…>` and `List-Unsubscribe-Post:
  List-Unsubscribe=One-Click` (RFC 8058; Gmail and Yahoo show their own Unsubscribe button and it works in one tap),
  and a visible link in the email's footer.
- `POST /api/newsletter/unsubscribe` (the one-click target) unsubscribes immediately, no page, no login. A GET on the
  same link (some mail scanners open links) never unsubscribes; the body link goes to the page with its one button.
- Unsubscribing is instant: the next send skips them even if an issue is already going out.
- **Unsubscribe lives in the emails only** (owner, 2026-12-11): the footer link and the mail apps' own button. The site
  shows no unsubscribe form; the unsubscribe page is reached only from an email's link (its token says who).

## N4 · Robots, and nobody subscribed by someone else (owner, 2026-12-11)

The standard way: **double opt-in**. Typing someone else's address only sends them one confirmation email; they're
never on the list unless they click it themselves, and the email says "If you didn't ask for this, ignore this email
and you won't hear from us." The per-address limits below stop anyone using the form to flood a stranger's inbox.
The visitor never sees a puzzle. Same silent layers as visitor feedback (`docs/public-redesign/feedback.md`,
"Bots"), reused, not copied:
1. **Double opt-in**: an address that never clicks the link is never emailed again and is deleted after 7 days. A bot
   can type addresses; it can't confirm them.
2. **Honeypot** field, checked on the server; filled → answer like a success, store nothing, send nothing.
3. **Signed minimum time** (the feedback form's HMAC token): faster than ~3 s after the page loaded → silently dropped.
4. **Rate limits** with the existing `rateLimit`: per IP 3 a minute and 10 a day; per address one confirmation email
   per 10 minutes and 3 a day (stops someone bombing a stranger's inbox); a site-wide daily cap of confirmation emails
   (env `NEWSLETTER_DAILY_CAP`, default 200).
5. **Same-origin check**, JSON only, small body cap, Prisma only, no internals in errors, no addresses in logs.
6. Addresses are validated (syntax, length ≤ 254, a domain with a dot); no disposable-domain list for now.

**Hardened (Claude Code, 2026-12-11; owner: "make sure our newsletter input is 100% secure and against bots").** On
top of the six:
- **The form's own token works once.** It carries a random number, dies after 2 hours, and the feedback window's token
  doesn't work here. A failed try asks for a new one by itself.
- **Robots are dropped before the database**: the honeypot and the token come first, the limits after.
- **One inbox is one inbox**, however it's spelled (`name+1@`, Gmail's dots), and a private domain gets at most 20
  confirmations a day, so a whole company can't be flooded either.
- **One IPv6 connection is one visitor** (it owns millions of addresses).
- **Without the database nothing goes out**: those limits refuse instead of letting through.
- **Made-up domains get no email** (a DNS lookup after the answer; a bounce hurts our standing as a sender).
- **The confirmation link carries a second secret** that no other email has. Someone forwarded a newsletter can
  unsubscribe its owner, never put them back on the list.
- **The daily cap alerts us** (Sentry) when it's spent: from then on real people get no email either.
- Tests: `e2e/newsletter-rules.spec.ts` (the rules), `e2e/newsletter.spec.ts` (the routes and a person's whole way).

## N5 · Admin
Admin menu, group **Gallery**, two items after Content: **Subscribers** (Phosphor `EnvelopeSimple`, the site's envelope) and **Newsletter** (`PaperPlaneTilt`). Design: `admin-subscribers.dc.html`,
`admin-newsletter.dc.html`.

**Subscribers** (`/admin/subscribers`):
- Header "Subscribers", line "People who asked for news of new exhibitions and artists."; three counts: Subscribed,
  Waiting to confirm, Unsubscribed (last 30 days).
- Tabs Subscribed / Waiting to confirm / Unsubscribed, search by address, the table: Email, Status chip, Since
  (confirmed date), Source, Last sent; ⋮ per row: **Delete…**. Checkboxes and a bulk **Delete…** bar.
- **Delete** (owner: "make sure we can delete subscribers"): confirm dialog "Delete {n} subscriber(s)? They're removed
  from the list at once and get no email about it. This can't be undone." red **Delete**. Logged in the audit log
  (count, not the addresses).
- **Export CSV** (email, status, since) for the owner's own records.
- No "add by hand": people subscribe themselves (consent). Q-N3 if the owner wants to invite someone (it would send the
  confirmation email, never add them directly).

**Newsletter** (`/admin/newsletter`): the list of issues (Draft / Sent, subject, date, "Sent to 412"), **New issue**.
The editor (one page, autosaves like the content editor, the admin's save bar):
- Subject, preheader (the grey line inboxes show), and blocks in order: **Heading**, **Text** (bold, italic, links),
  **Exhibition** (pick one: its cover, title, artist, dates, "Visit the exhibition" button, all read from the site),
  **Artist** (pick one: portrait, name, short bio, "Meet the artist"), **Image** (upload, caption), **Button**,
  **Divider**. Drag to reorder, ⋮ to remove.
- **Start from…**: "New exhibition" or "New artist" prefill the issue from a picked exhibition / artist (purpose 1);
  "Blank" for special announcements.
- Right side: live preview with Desktop / Phone switch, exactly what is sent.
- **Send a test to me** (the admin's own address, marked [Test]).
- **Send to {n} subscribers…**: a confirm dialog that repeats the subject and the count, and asks to type SEND; then
  the issue shows "Sending… 120 of 412" and "Sent to 412 · 3 failed" (failed ones listed, Retry). Sent issues are
  read-only, with **Duplicate**.
- Only admins (not gallerists, not artists) see both pages.

## N7 · Tracking (owner, 2026-12-11: "I need to track that page too")

Two complementary sources, never personal data in either:

**1. Our own records (complete, no cookies needed).** Every unsubscribe stores how and from where:
`unsubscribeMethod` (`page` = our page's button, `one_click` = the mail app's button) and `unsubscribedFromIssueId`
(each email's unsubscribe link carries its issue, e.g. `?token=…&issue={slug}`). The admin shows it:
- Admin › Newsletter, each sent issue: **Sent to 412 · Unsubscribed 3** (and on the issue's page, the 3 split by
  method).
- Admin › Subscribers › Unsubscribed tab: columns **Unsubscribed on**, **From** (the issue's subject) and **How** (Our
  page / Mail app button).
- Admin › Subscribers header: subscribed, waiting, and unsubscribed in the last 30 days (already drawn).

**2. GA4 events (the site's existing setup, `track()` in `src/lib/analytics/track.ts`, Consent Mode: only visitors who
accepted analytics; add them to `docs/analytics/README.md`):**

| Event | When | Parameters |
|---|---|---|
| `newsletter_subscribe` | The footer form is accepted (after the server answers) | `source` footer |
| `newsletter_confirm` | The "You're subscribed" page is shown after a valid link | — |
| `newsletter_unsubscribe_view` | The Unsubscribe page is shown after a valid link | `issue` slug |
| `newsletter_unsubscribe` | The Unsubscribe button worked | `issue` slug |
| `newsletter_resubscribe` | "Subscribe again" on the goodbye page | — |
| `newsletter_link_expired` | The expired-link page is shown | `page` confirm / unsubscribe |

**Never send the token or the address to GA.** These pages have the token in their URL: like Stripe's client secret
today, the init script sends GA a `page_location` without the query string on `/newsletter/*`, and no event carries
an email. The one-click (mail app) path has no page, so only our own records see it.

## N6 · Legal, in the site (not legal advice: the owner's lawyer should read the final texts)
- **Privacy policy**, a new section "Newsletter": what (email only), why (news of new exhibitions and artists, special
  announcements), legal basis (consent, GDPR art. 6.1.a), who delivers it (Resend, as processor: check the data
  processing agreement and transfer safeguards, Q-N4), how long (above), rights and how to withdraw (any email's
  unsubscribe link, or contact@), minimum age 18 (owner, 2026-12-11).
- Every newsletter says why it's received (the company's name and address came out: owner, 2026-12-11; the board still
  draws them), then **Unsubscribe** alone on its line, 44 px tall, easy to tap on a phone (owner, 2026-12-11):
  "You're receiving this because you subscribed at theartroom.gallery." + **Unsubscribe**.
- Consent proof = the `consentText` version + `confirmedAt` (double opt-in). No pre-ticked anything, no subscribing
  people from orders or inquiries (that would need its own consent).

## Designs

Canvas page **Newsletter**: https://claude.ai/code/artifact/04ff0532-a841-457e-84a5-cd737eb4a56e (copies in `designs/`;
read them as the visual spec, build with the existing components; images load only on the canvas). The footer boards
reuse the real `logo.svg` and network icons; the emails reuse `lib/emails/layout.ts` (header, footer) exactly.

| File | What it shows | Step |
|---|---|---|
| `footer-desktop.dc.html`, `footer-phone.dc.html` | The footer with the new Newsletter band between the brand and the networks | N2 |
| `footer-states.dc.html` | After Subscribe ("Check your inbox", but see N2 for an address already on the list) and an invalid address | N2 |
| `newsletter-pages.dc.html` | You're subscribed, Unsubscribe (one button), You're unsubscribed, expired link | N2, N3 |
| `newsletter-emails.dc.html` | The confirmation email and an issue (New exhibition), with the unsubscribe footer | N2, N5 |
| `admin-subscribers.dc.html` | Admin › Subscribers: counts, tabs, search, selection bar, Delete… and its dialog, Export CSV | N5 |
| `admin-newsletter.dc.html` | Admin › Newsletter editor: subject, preview line, blocks, Add, live preview, Send a test, Send to n… | N5 |

## Owner's answers (2026-12-11: "Agree with all")
- **Q-N1** No checkbox: the form exists only for the newsletter, with double opt-in.
- **Q-N2** Send from a separate address, `news@theartroom.gallery` (one DNS step in Resend; order emails keep
  `contact@`). Replies go to `contact@` (Reply-To).
- **Q-N3** No inviting from the admin for now: people subscribe themselves.
- **Q-N4** The owner checks that Resend's data processing agreement is signed before the first send.
- **Q-N5** (open, Claude Code) Do the Terms and conditions show the company's legal details? If not, add them there
  before the footer line goes.

## Questions (history)
- **Q-N1** Is the form without a checkbox fine for your lawyer (the form exists only for the newsletter, with double
  opt-in), or do you want "I accept the Privacy policy" with a box to tick?
- **Q-N2** Send newsletters from `contact@theartroom.gallery` (today's address) or a separate one such as
  `news@theartroom.gallery` (keeps order emails' reputation apart; needs one DNS record in Resend)?
- **Q-N3** Should you be able to invite someone by email from the admin (they still confirm), or never?
- **Q-N4** Resend processes the list: confirm its DPA is signed for the account.

## Built (Claude Code, 2026-12-11)

N1–N7 on `feat/AR-200-newsletter-flow`. Tests: `e2e/newsletter-rules.spec.ts`, `e2e/newsletter.spec.ts`,
`e2e/newsletter-admin.spec.ts` (no test sends an email).

- **N1** Tables `NewsletterSubscriber`, `NewsletterIssue`, `NewsletterDelivery`. On dev / staging; **production still
  needs them** before the release.
- **N2–N4** Footer form, double opt-in, welcome email, the confirm and unsubscribe pages, one-click unsubscribe, the
  bot checks (N4 "Hardened"). The daily job that deletes old rows runs inside `api/cron/reconcile-orders`.
- **N5** `/admin/subscribers`, `/admin/newsletter`, `/admin/newsletter/[id]`; the issue's public page
  `/newsletter/[slug]` (a draft's is the admins' alone). Code in `src/components/admin/newsletter`,
  `src/lib/newsletter`, `src/app/api/admin/newsletter`. Deletes, exports and sends go to the audit log (how many,
  never an address).
- **How a send works** (`lib/newsletter/sendIssue.ts`): pressing Send freezes the issue and puts everyone subscribed
  in line; they go out 100 at a time. It can stop at any moment (a deploy, Resend's daily limit) and carries on from
  where it was. Nobody gets it twice: each call to Resend carries a key it recognizes. Someone who unsubscribes while
  it goes out is skipped.
- **N6** `privacy-section.md` has the text to paste in production (it's in dev already). Every newsletter ends with why
  it's received and Unsubscribe; not the company's address (owner, 2026-12-11).
- **N7** Both sources; the events are in `docs/analytics/README.md`.

**Where it differs from the boards or the text above**
- An exhibition's or artist's text block goes above its button, as drawn, though it's the next block in the editor.
- Pictures in emails are whole, never cropped.
- The editor saves by itself as you type ("saved just now"); there's no save bar.
- Opening the unsubscribe or confirm link never changes anything by itself; the page (or the mail app's button) does.
- A phone shows the newsletter at its own width: the email layout no longer overflows (only the newsletter's emails;
  the order emails keep theirs, Q-N9).
- The editor's gray hint text ("One or two sentences…") shows now; it never did, in any of the site's text editors.

## Questions (Claude Code, 2026-12-11)
- **Q-N5** Answered: the live Terms and conditions show the company's name, tax number, address and email, so the
  footer line could go.
- **Q-N6** The "This link has expired" page says "Links in our emails last 7 days". That's true of the confirmation
  link; an Unsubscribe link works for as long as the address is on our list. Whoever meets that page from an old
  Unsubscribe link is already off it: should it say "You're no longer on our list" there?
- **Q-N7** Answered (owner, 2026-12-11): the Privacy policy no longer says we record opens and clicks. Done on dev; the
  owner deletes it in production (`privacy-section.md`).
- **Q-N8** Answered (owner, 2026-12-11): **18**, for the newsletter too.
- **Q-N9** The order emails (confirmation, shipped, refund…) are also wider than a phone's screen. The same one-line
  fix would work there; not done because it changes every email. Do it?
- **Q-N10** A company's mail scanner that runs scripts could confirm a subscription for someone, because the confirm
  page confirms by itself. One "Confirm subscription" tap would close it, at the cost of one more step. Add it?
