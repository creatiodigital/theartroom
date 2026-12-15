# Selling unique pieces: the plan

> Exported from the Claude Doc https://claude.ai/artifact/NHxA7xeCoMW72CFA9vHP18 on 13 Dec 2026 (rev 205). Designs: https://claude.ai/artifact/LTWW8QpZpVScsSUrrU3Zg1 (sample data). The doc is the source of truth; re-export after changes. This plan supersedes README.md in this folder wherever they differ. Build steps: BUILD.md.

Dec 12, 2026 · @Eduardo Plaza

## Purpose and status

The Art Room will sell original works as its main offer, with prints as the complement. This plan sets out how a unique piece is listed, bought, prepared, packed, shipped and paid for, so the gaps are closed before anything is designed or built.

Status: a draft to refine with the owner. Lines marked **Proposal** are Claude's suggestions, not decisions. Open points are collected in the last section.

In scope: originals of image works (paintings, drawings, works on paper) and Objects (sculptures). Out of scope: the print flow, which stays as it is (configurator, cart, checkout, TPS).

### Three ways to sell an artwork

Every sale on The Art Room goes through one of three buttons. This plan covers the two new ones.

| Button | What is sold | Process | Status |
| --- | --- | --- | --- |
| **Order print** | A print of the work | Automatic: configurator, cart, Stripe checkout, TPS | Live today |
| **Buy now** | The original, at or under the cap | Automatic: one-piece checkout, payment on hold until the owner approves | To build |
| **Inquire to buy** | The original, above the cap | Manual: inquiry, offer, bank transfer or payment link | To build |

One artwork can offer **Order print** together with **Buy now** or **Inquire to buy**. Once the original is sold, the artist chooses whether its prints keep selling.

## Decisions already made

These are the owner's decisions. The 12 Dec ones replace the earlier rule that an original and its prints had to be separate artworks (25 Nov) and the idea of two linked records (9 Dec).

| Date | Decision |
| --- | --- |
| 12 Dec | Unique pieces are the gallery's main offer. Prints are a complementary option. |
| 12 Dec | One artwork holds both the original and its prints. Any original can also sell prints, a sculpture included, from a good high-res photo. |
| 12 Dec | The artwork admin page gets a new section, **Sell as unique piece**, on the same page as today's sections. No new tab. |
| 12 Dec | That section holds the price, real dimensions, weight and materials of the piece. |
| 12 Dec | A toggle shows whether the piece is still available or sold. |
| 12 Dec | A toggle shows or hides the **Buy this piece** option, at any time. |
| 12 Dec | Unique pieces get a full, separate admin flow, apart from print orders. A large build, done without rushing. |
| 12 Dec | A price cap of €2,000: at or under it, buyers go through a checkout up to payment. Above it, they inquire personally. |
| 12 Dec | Under the cap, payment uses the same Stripe flow as prints. Above it, the buyer pays by bank transfer or, if they agree, a Stripe one-time payment link. |
| 12 Dec | Every sale has a preparation time: the owner confirms availability with the artist, that the piece can ship to the buyer's country or city, and its packing needs. |
| 12 Dec | Buyers are shown a clear step-by-step of what will happen, and a dedicated page explains how buying works. No false hopes, for buyers or artists: every page and message says plainly what can and can't happen. Extra clear and explicit everywhere, including that the gallery is online only, with no physical space. |
| 12 Dec | Artists pack their own artworks, following very clear packing guidance like Saatchi Art's, because insurance won't pay for a badly packed work. The artist alone is responsible: if a piece arrives damaged because of bad packing, the buyer is refunded and the artist isn't paid. This goes in the contract. |
| 12 Dec | Shipping goes directly through DHL Express (quotes, labels, pickups, tracking), connected by its API, once DHL approves the account for art (13 Dec: Easyship refuses unique pieces). Originals are insured by a separate policy the gallery takes out, because carrier cover isn't enough for art. Insurance is mandatory: no original is sold before a policy is in force, and none ships uninsured. |
| 12 Dec | A piece too delicate, or too complex to pack or ship, is not sold as a unique piece. |
| 12 Dec | Artists in countries with difficult customs or unreliable couriers don't sell unique pieces. The same for buyers: nothing ships where safe arrival can't be guaranteed (for example Africa or South America). Outside the published list there's no automatic sale. A manual sale is always possible, case by case, when the owner agrees: for example the buyer collects the piece in the artist's country, or the artist ships it with a service they trust. |
| 12 Dec | The main menu is explicit, with no Collect: Exhibitions, Artists, Originals, Prints, About, Contact (owner, 13 Dec). One page per artwork, with both buttons when it sells both: Buy now or Inquire to buy for the original, Order a print for prints. |
| 12 Dec | Artist admin pages explain clearly everything an artist must do to start selling a unique piece. |
| 12 Dec | Artists are paid only against a proper legal invoice. No cash or informal payment; an artist who won't invoice doesn't sell. |
| 12 Dec | Buyers have 14 days to return a piece after delivery. With 1 to 2 weeks of shipping, artists are paid about one month after the sale, never before the window closes. Buyers must photograph and film the unpacking: it's the only proof accepted for a damage refund. |
| 12 Dec | A status panel in admin, as for prints, where the owner sets each sale's status by hand: shipped, delivered, refunded and so on. Automatic payments start On hold: the money is held until the owner approves, and returned if the piece can't be sold or shipped. |
| 12 Dec | Gallerists get a cut on unique pieces, as they do on prints, but only the owner controls statuses, prices and approvals. Gallerists fill in the pieces' details for their artists and are their contact. The menu has Originals and Prints as separate items. Prices under the cap are public. Prints of an original can be any edition type, and an artist can end a limited edition early once the original sells. For originals, the price is what buyers pay, the same price as anywhere else; the gallery's commission (a general rate, editable per piece) is taken out of it, as in any gallery (owner, 13 Dec). Prints keep the commission on top. The cap is €2,000. Artists fill in the section, and every piece needs the admin's approval before it goes live. |
| 23 Nov | The seller of record is The Art Room Gallery SL. It invoices the buyer for the full price and pays the artist through Payouts. |
| 23 Nov | Reserved and Sold are shown publicly. An Inquire option stays on every work, as a lead. |
| 23 Nov | The gallery issues the certificate of authenticity. The artist signs it by hand, and it travels with the piece. (12 Dec) It's generated from a template with The Art Room's logo, emailed to the artist with the order, signed and put in the parcel. Photos sold as unique pieces included. |

## The artwork

Every artwork is one record. Two independent switches decide what it sells: **Sell as unique piece** and **Print sales** (today's section, unchanged).

| Kind of work | Example | Original | Prints |
| --- | --- | --- | --- |
| Original and prints | Painting, drawing, sculpture with a good photo | Main offer | Complement |
| Original only | No good photo, or the artist refuses reproductions | Yes | No |
| Prints only | Digital photography | No | Yes, as today |

### The Sell as unique piece section

It sits first in the editor's On this page menu, above Print sales. It holds every fact about the physical piece, so nothing is asked twice.

| Field | Purpose | Public |
| --- | --- | --- |
| Sell as unique piece (switch) | Turns the section on | — |
| Status: Available / Sold | The owner's toggle. Reserved is added automatically while an order is open. | Yes |
| Show Buy this piece (switch) | Hides or shows the purchase option at any time, whatever the status or price | — |
| Price (€) | The price buyers pay for the piece. The gallery's commission is taken out of it; the artist earns the rest. | Only when Buy is possible (see Two ways to buy) |
| Materials | For example Oil on linen | Yes |
| Size, H × W × D (cm) | The real size, also used by the 3D room | Yes |
| Framed size, H × W × D (cm), optional | Shown on its own line, "(framed)" | Yes |
| Weight (kg) | Shipping quotes | No |
| **Proposal:** Packing type | Works on paper, unframed canvas, framed with glazing, sculpture. Sets how much the packing adds to size and weight. | No |
| **Proposal:** Only for sale on The Art Room | The artist commits not to sell it elsewhere while Buy is shown | No |
| **Proposal:** Hide when sold | Removes the piece from public lists once sold | — |

### Display and care (filled in by the artist, shown to buyers)

The section asks the artist, in plain questions with ready-made choices plus a free note, everything a buyer needs to live with the piece. The answers show on the public artwork page under **Display and care**, and again in the Buy now wizard.

| Question to the artist | Choices |
| --- | --- |
| How is it displayed? | Ready to hang · Needs a frame · Stands on its own · Needs a pedestal or plinth · Needs a shelf or table · Wall-mounted, fixings included · Other |
| How does it hang? | Wire · D-rings · Hook on the back · Nothing yet |
| Does it need assembly? | No · Yes (a short note how) |
| Where can it live? | Indoors only · Can be outdoors · Away from direct sunlight · Away from humidity or heat |
| Is anything fragile? | No · Yes (which part) |
| Surface finish | Matte · Satin · Gloss · Varnished |
| Framing and glazing | Unframed · Framed (material, colour) · Glass · Acrylic · Anti-reflective |
| Edges (canvases) | Painted · Unpainted · Not a canvas |
| Signature | Front · Back · Certificate only |
| Condition | No marks or flaws · Notes (with photos) |
| How to care for it | Free note, for example "dust with a dry soft brush only" |

The questions adapt to the kind of work: a sculpture isn't asked about canvas edges, a drawing isn't asked about pedestals. Every required question must be answered before Start selling.

### Data, in short

- One set of exact fields for size and weight. Today they exist twice: free-text Technique and Dimensions in Details, and exact height, width, depth and weight for Objects. When the section is on, Details stops asking for them.
- The `saleMode` field built in step U1 holds one value and can't express two switches. It becomes a **Sell as unique piece** flag beside today's `printEnabled`. It isn't in production yet, so the change is free.
- The artist's pickup address is set once in their Profile (Pickup address for originals: contact, address, phone, courier hours and access, notes), private to the gallery and the courier. Each piece can optionally use a different pickup address (owner, 13 Dec), for a second studio or storage; shipping is quoted from the address the piece uses. Buyers only see the city and country.

### Prints of an original

- The Print sales section stays below, as today. For Objects it needs a print photo of its own, because the 3D model can't be printed.
- When the original sells, its prints keep selling unless the artist turns Print sales off. It's the artist's choice. While they stay on, the page reads: "Original sold · Prints available".

### Photos and video of the original

A buyer of an original needs to see the real object from every side, not only a front image or the 3D render. Most of this exists already and is reused.

| Exists today (checked in the repo, 12 Dec) | For originals |
| --- | --- |
| **Supplementary media** on every artwork: close-ups, studio shots, up to 60 items, of which 2 videos; photos at least 2,000 px on the long edge | Reused as the original's gallery on its page |
| Objects label each photo with a view: front, back, side, detail, room, process, reel | The same views extended to paintings and drawings when Sell as unique piece is on |

**Required before Start selling** (part of the artist's checklist): front, back, a detail of the surface, and one showing scale (in a room or with a person). **Recommended:** side or edge, the signature, the framing, and a short video turning around or moving past the piece, showing texture and light.

The artwork page shows these views under the main image, as White Cube does (front, angle, in a room, detail). Every piece also has a 3D version (owner, 13 Dec): paintings, sculptures and objects alike. It appears as a View in 3D tile beside the photos, and as an In 3D, real size view next to the measured drawing, so buyers can turn the piece and see it at its real size in a room. The measured drawing follows the print configurator's style: outside dimensions above and left, the work itself below and right; for a sculpture, front and side views with height, width and depth.

### No surprises on arrival

Buyers never see the piece in real life before it arrives. The page must answer every question in advance, so nobody writes "I thought it was bigger" or "I thought it was shinier". Each answer below is a required field or photo in the Sell as unique piece section, unless marked optional.

| A buyer might think | What prevents it |
| --- | --- |
| "I thought it was bigger" | Size in cm and inches, the drawing to scale with a silhouette, and a photo of the piece in a room or beside a person |
| "I thought it was shinier" (or more matte) | **Surface finish**: matte, satin or gloss, varnished or not. A short video moving past the piece, so light shows on the surface |
| "The colours are different" | Photos in daylight, without filters or colour editing, stated on the page. A line saying screens show colour slightly differently |
| "I didn't expect that texture" | A close-up in side light showing the surface: impasto, paper grain, brushwork |
| "It came without a frame" / "the frame isn't what I expected" | **Framing**: unframed, framed (frame material and colour), glazing (glass or acrylic, anti-reflective or not), mount. Photos of the framed piece and of its corner |
| "I can't hang it" | **Ready to hang** or not, and how: wire, D-rings, nothing. For canvases, whether the edges are painted |
| "There's a mark on it" | **Condition notes** from the artist: any marks, signs of age, repairs. Optional when there are none, but the artist ticks "No marks or flaws" |
| "It's heavier than I thought" | Weight in kg, shown on the page |
| "Where's the signature?" | Where it's signed (front, back), with a photo |
| "I didn't see the back" | A photo of the back, always |

- These details also form the artist's **condition report**, saved with the sale. The same record is the proof for the insurer and for any damage claim.
- **Proposal:** a line on every original's page: "Have a question about this piece? Ask us before you buy", opening the inquiry form. Better a question before than a return after.
- In the Buy now wizard, the first step repeats the key facts (size, finish, framing, condition) next to the photos.

## Two ways to buy

A piece is bought through **Buy this piece** (a checkout up to payment) only when every rule below holds. Otherwise the buyer inquires.

| Rule for Buy this piece | Why |
| --- | --- |
| Status is Available, and no other order is open on the piece | One piece, one buyer |
| Show Buy this piece is on | The owner's switch |
| Price is at or under the cap (€2,000) | Higher values are handled personally |
| The buyer's country is on the Buy now country list | Only routes the owner trusts |
| A live shipping quote exists from the artist's address to the buyer's, for the packed box | No quote, no automatic sale |
| **Proposal:** the packed box is within courier limits (size and weight) | A piece beyond them isn't sold as a unique piece |

### How the rules show on the page

- Under the cap: the price shows, with a **Buy this piece** button. The country is only known at checkout, so checkout asks for it first. If the country isn't on the published list, checkout stops, says the piece can't be delivered there automatically, and offers to contact the gallery: "We don't deliver to {country}. Only in rare cases can we arrange a sale personally, for example if you can collect the piece in the artist's country." with a quieter Ask about an exception link, never a promise. If only the shipping quote fails, checkout turns into an inquiry with what the buyer typed kept.
- Above the cap: **Proposal:** no price shown, as decided on 23 Nov (White Cube style). Only **Inquire about this piece**.
- Show Buy this piece off: no price and no button. Inquire to buy stays, so buyers can always ask about a piece.
- Sold: "Sold", Ask about similar works, and prints if they're on.

### Buttons on the artwork page

Today a work has two buttons: **Order print** and **Inquire**. The original gets its own buying button, worded by price: **Buy now** up to the cap, **Inquire to buy** above it. In this plan, "Buy this piece" means the Buy now path.

| The piece | Original | Prints (if on) |
| --- | --- | --- |
| Available, at or under the cap | **Buy now** (price shown) | Order print |
| Available, above the cap | **Inquire to buy** | Order print |
| Available, buy button hidden by the owner | **Proposal:** Inquire to buy | Order print |
| Reserved | Reserved, with Inquire to buy to join the waiting list | Order print |
| Sold | Sold, with Ask about similar works | Order print |
| Not for sale as an original | **Proposal:** Ask a question | Order print |

- The original's button comes first and is the strongest. Order print sits under it, quieter: prints are the complement.
- **Proposal:** a small line under the original's button links to the How to buy page: "How buying an original works".

### The cap

- One setting in Admin › Pricing, applied to the price of the piece (which already includes the gallery's commission), before shipping and taxes.
- A change applies to new orders only. Open orders keep their terms.
- **Proposal:** keep it well under €10,000. That's where EU anti-money-laundering identification rules for art sales start, as the gallerists doc notes. To confirm with the gestor.

## Where buyers find what's for sale

The main menu gets one entry for everything that can be bought, with two categories: **original artworks** and **prints**. Today's Prints item moves under it.

### Reference: White Cube (checked 12 Dec 2026)

- The main menu item is **Collect**. Its submenu: Available Artworks, Prints & Multiples, Art Fairs, Salon, Consignments, Create Account.
- **Available Artworks** (originals): only a few works show publicly. Prices are hidden behind a free account. An artwork page shows materials, size in cm and inches, "Price upon request", **Enquire** and "Login for pricing".
- **Prints & Multiples** is a real shop: a price on each work, a Purchase button, a cart, a currency switch, and labels such as One left, Sold out, Framed and Collection of 9. Some editions still say "Price upon request" with Inquire.
- So their split is: originals by inquiry, editions by checkout. The Art Room adds a middle path: originals under the cap bought by checkout.

### Proposal for The Art Room

| Menu item | Shows |
| --- | --- |
| **Originals** | Every piece with Sell as unique piece on: Available first, then Reserved and Sold. Filters: artist, medium, Buy now or Inquire to buy, available only. Links to How to buy. |
| **Prints** | Today's Prints page, unchanged |

- The menu is explicit (owner, 13 Dec): Exhibitions, Artists, Originals, Prints, About, Contact. No Collect and no dropdown. How to buy is linked from the Originals page, every original's page, checkout and the footer.
- Gallery labels on cards: Available, Reserved, Sold, Original, Also as a print.
- Under the cap the price is public, to everyone, with no login (owner, 12 Dec: no surprises).

### A page that explains how buying works

Buyers need to know the process before they buy. A dedicated page sits in the same menu, next to Original artworks and Prints. Its name is open: **How to buy** or **How it works**.

What it covers, in this order:

1. Originals and prints: the difference, in two lines.
2. Why there are two buttons: Buy now for pieces up to the cap, paid online. Inquire to buy for more valuable pieces: we don't take automatic payments for them, so we can agree every detail with the buyer personally.
3. The steps, the same ones shown at checkout: payment on hold, confirmation with the artist, payment taken, packing, shipping, delivery.
4. Timing: about 2 working days to confirm, 1 to 2 weeks to deliver.
5. Payment: card on hold under the cap; bank transfer or payment link above it. Money returned in full if the piece can't be sold.
6. Shipping, duties and insurance, with the published list of countries we deliver originals and prints to. Wording: "We only deliver to these countries. We don't deliver anywhere else. In rare cases, for example if you can collect the piece in the artist's own country, we can arrange a sale personally. You can write to us, but most requests can't be accepted."
7. Returns: 14 days after delivery. Damage: film and photograph the unpacking, from the sealed box to the piece. Those photos and videos are the only proof accepted to request a refund for a damaged piece.
8. Certificate of authenticity.
9. Prints: made to order, shipped in 7 to 10 working days, as today.
10. Contact.

It's linked from every artwork page, the checkout, the confirmation page and every buyer email.

## Design direction: originals first

The site today speaks mostly about prints. It moves, step by step, to originals first, with prints as the complement. Nothing about prints is removed: they move one step back.

### Where prints lead today (checked on theartroom.gallery, 12 Dec)

| Place | Today | Originals first |
| --- | --- | --- |
| Main menu | Artists, Exhibitions, Prints, About, Contact | Originals is added beside Prints. The Prints page itself stays, as its own separate page |
| Home page | A Fine-art prints block ("Every print, approved by the artist", Take a peek, Discover the prints) | An originals block first (available works, Buy now / Inquire to buy). The home page's prints section stays, as it is, after it |
| Artwork page | Order a print is the only buying button, with "From €273" | The original leads: status, price or Inquire to buy. "Also available as a print" sits under it |
| Exhibition and artist pages | Works shown with print prices | Works show Available, Reserved or Sold first. Print prices only on the artwork page |
| 3D rooms | Info panel offers the print | Info panel shows the original's status first, then the print |
| Take a peek videos | Print unboxing | Kept for prints. **Proposal:** a later video for originals, once the first ones have shipped |
| About and submissions copy | Describes prints in detail | Speaks of originals first, prints second |

### Step by step

1. **Wording and order.** Menu, home page order, artwork page order. No new features needed; it can start before originals are on sale, with Inquire to buy.
2. **Original artworks page and How to buy page**, with the first approved pieces.
3. **Buy now** on artwork pages, once the automatic flow is built.
4. **Exhibitions, artist pages and 3D rooms** show status first.

**Proposal:** a work with no original for sale keeps today's print-first page, so photographers who sell only prints lose nothing.

### Saying it plainly: an online gallery that sells originals

Visitors and artists must understand that The Art Room, though online, sells original works, not only prints. Every place that describes the gallery says it.

| Who | Where | Message |
| --- | --- | --- |
| Visitors | Home page intro (today: "an online gallery for contemporary art") | Original works by contemporary artists, sold directly from their studios. Fine-art prints too. |
| Visitors | About page | How an online gallery sells originals: every piece approved, packed by the artist, insured, with a certificate. |
| Visitors | Original artworks and How to buy pages | Why buying an original online is safe: money on hold until confirmed, insured delivery, 14 days to return, certificate signed by the artist. |
| Artists | Submissions call on the home page (today: prints and a 3D room) | Propose an exhibition and sell your originals, and prints if you wish. |
| Artists | Artist admin information page and Artist Guide | What selling an original involves, from the first checklist to getting paid. |
| Both | Newsletter and social media | **Proposal:** a big launch announcement that The Art Room now sells originals (owner, 12 Dec). |

The wording is written with the designs. It follows the rule above: no promise the gallery can't keep.

### Extra clear and explicit, everywhere

A past open call drew proposals from artists who thought the gallery had physical spaces in Madrid and Vienna, because the Contact page didn't say otherwise. So every page, email and form in these processes states the facts that could be misread, in plain words, where the reader is at that moment. Nothing is left to be guessed.

| Fact that must be stated | Where it's said |
| --- | --- |
| The Art Room is an online gallery. There is no physical space to visit, and works can't be seen in person. | Home intro, About, Originals page, How to buy, every artwork page with an original, the inquiry form |
| The original is in the artist's studio, in {city, country}, and ships from there, not from the gallery. | Artwork page ("Ships from Vienna, Austria"), checkout, order emails |
| The price shown is what the buyer pays for the piece. Shipping, VAT and duties are shown before payment. | Artwork page, checkout |
| Buy now: the money is held, not taken, until the gallery confirms with the artist, within 2 working days. | Buy now button area, checkout, order email |
| Inquire to buy: sending the form is a question, not a purchase or a reservation. | Inquiry form, its confirmation email |
| Delivery only to the listed countries. Elsewhere, sales are rare exceptions. | How to buy, checkout |
| 14 days to return, return shipping paid by the buyer, damage reported within the stated time with unpacking photos and video. | How to buy, checkout, delivery email, terms |
| A print is a reproduction, made to order; the original is a unique work. Each is labelled as such. | Artwork page, Originals and Prints pages, cart |
| Artists: originals stay in the studio until sold. The gallery doesn't exhibit, store or collect them. The artist packs and hands them to the courier. | Artist info page, Sell as unique piece section, Artist Guide, open calls |
| Artists: paid about one month after the sale, only against a legal invoice. | Same places |
| Open calls: an exhibition at The Art Room is online, with a 3D room. There's no physical show. | Every open call and submissions text |

Each design is checked against this table before it's approved.

### The launch announcement

A big announcement across the gallery's channels: The Art Room now sells original works.

- **Channels:** Instagram, Facebook and Pinterest (the gallery's accounts linked in the footer), the newsletter, and an announcement on the home page.
- **What it shows:** the first approved originals, with photos and video; how buying works; Buy now and Inquire to buy explained in one line each.
- **For artists:** a second message inviting artists already on the gallery to put their originals on sale, with a link to the guide.
- **Proposal:** launch once at least 10 to 20 originals are approved and live, so the Original artworks page doesn't look empty.
- **Proposal:** a short launch video, in the style of the existing Take a peek videos.

## Buyer journey

The buyer sees the same short list of steps on the artwork page, at checkout, on the confirmation page and in every email. The current step is marked, so nobody wonders what happens next.

### Buy this piece (under the cap)

1. **Checkout.** Country first, then the address. The total shows the price, shipping, VAT and, outside the EU, duties. The card is authorized, not charged. The piece shows Reserved at once.
2. **We confirm with the artist.** Availability, packing date and shipping. **Proposal:** an answer within 2 working days. Until then the payment stays on hold. If the piece is no longer available or can't ship to the buyer, the money is returned in full, and nothing is ever charged.
3. **Payment taken.** The buyer gets a confirmation email and the piece shows Sold.
4. **The artist packs the piece** following the gallery's packing guide, and sends photos of it and the sealed box.
5. **Collected by the courier.** Insured, with tracking. Delivery usually takes 1 to 2 weeks from the order.
6. **Delivered.** The buyer has 14 days to return the piece. The shipped email and the How to buy page ask them to photograph and film the unpacking: without it, a damage claim can't be accepted. Proposal: the same "A small request" reminder prints already show after checkout.

### Inquire about this piece (above the cap, or not eligible)

1. **Inquiry.** A short guide to how buying an original works, then a form: name, email, country and city, message.
2. **We confirm with the artist** and get a shipping quote.
3. **One final offer.** Price, shipping and taxes, sent by email. Paid by bank transfer or, if the buyer agrees, a Stripe payment link. **Proposal:** valid for 7 days. The piece shows Reserved while it's open.
4. **Payment.** Then the same as steps 4 to 6 above.

### Emails to the buyer

One at each step: order received, confirmed and charged (or released), packed, shipped with tracking, delivered. Inquiries also get: inquiry received, offer sent, offer expiring, offer expired.

## The Buy now wizard

Buy now opens a visual wizard of its own, like the print configurator, built for a single original: a painting, a drawing, a sculpture or a decorative object. There are no variants and nothing to configure, so the wizard shows the piece itself as clearly as possible, then deals with delivery, the total and the process. Payment is through Stripe, as for prints.

1. **Your piece and how buying it works.** The exact piece being bought, shown large: its high-res photos and video (front, back, detail, scale), switchable like a gallery. Its price, materials, and where it ships from. Its \*\*real dimensions drawn to scale\*\*, as the print configurator does: height and width with arrows for a painting or drawing, plus the framed size when it has one; for a sculpture or object, a front and a side view with height, width and depth, and the weight. \*\*Proposal:\*\* a simple human or chair silhouette beside it, to show the scale at a glance. The steps on one line: payment on hold, confirmation with the artist within 2 working days, packing, insured delivery, 14 days to return. A link to the full How to buy page.
2. **Where should we send it?** Country first. Not on the list: the wizard stops, explains why, and offers Inquire to buy with the details kept. Then name, email, phone for the courier, address, and **notes for the delivery** (floor, access, hours, a neighbour).
3. **Your total.** Price of the piece, shipping (live quote), VAT, and for non-EU countries the duties, collected or payable on delivery, stated in words. The estimated delivery window.
4. **Before you pay.** In plain words, each with a tick box: the payment is held, not taken, until confirmed; the money comes back in full if the piece can't be sold or shipped; 14 days to return, return shipping paid by the buyer; please film and photograph the unpacking. Links to the terms of sale and the return form.
5. **Payment.** Stripe's card form and PayPal, a button reading "Place on hold €{total}", not "Pay".
6. **Confirmation.** "Your payment is on hold", the order reference, and the steps with dates. The same steps arrive by email.

### The buyer's order page

**Proposal:** each order has a private page, reached from every email, showing its current step, tracking, the unpacking reminder and the return form. No account needed.

### The return and damage form

One form, reached from the order page, the delivery email and the How to buy page. It replaces emails back and forth, and it starts the Return requested status in admin.

| The buyer chooses | What the form asks | What happens |
| --- | --- | --- |
| **I want to return it** (no reason needed) | Order reference and email; a reason, optional | Return instructions and the return cost; refund once the piece is back and checked |
| **It arrived damaged** | Photos and video of the unpacking and the damage; the date it arrived | The gallery claims from the insurer; refund or repair |
| **It hasn't arrived** | Order reference | The gallery checks tracking and claims if lost |

The form also serves as the EU withdrawal form, so its wording follows the official model, and it says plainly the deadline for each case.

## Order lifecycle

Every unique-piece sale, bought or inquired, is one record that moves through the same stages. The card is charged only after the artist confirms.

```
Buy now:       On hold (money held, piece Reserved) → Owner approves (artist confirms, shipping OK)
               → Payment taken (Sold) → Packed by the artist → Collected → Delivered
               → Return window closes (14 days) → Artist paid (against invoice, ~1 month)
Off-ramps:     not approved → Money returned (never charged, Available)
               problem after delivery → Refund (damage claim or return)
Inquire to buy: Inquiry → Offer sent (bank transfer or Stripe link) → joins at Payment taken
```

An inquiry joins the same path once its payment arrives, by bank transfer or payment link. Each stage has an owner and a deadline:

| Stage | Who acts | Deadline |
| --- | --- | --- |
| Order placed | Buyer | — |
| Artist confirms | Artist, then the admin approves | 48 h (alert to the admin on day 5 of the hold) |
| Payment taken | Admin (capture) | Before the card hold expires, about day 7 |
| Packed by the artist | Artist | The date the artist gave when confirming |
| Collected | Courier, booked by the admin | The pickup date |
| Delivered | Courier | Carrier's transit time |
| Return window closes | — | 14 days after delivery |
| Artist paid | Admin, through Payouts | After the window closes, against the artist's legal invoice: about one month after the sale |

### The status panel in admin

Like the print Orders page, unique pieces get their own **Admin › Sales › Unique pieces**, where the owner sets each sale's status by hand.

**On hold** is the first status of every Buy this piece order. The money is held, not taken, until the owner approves. The owner approves only once the artist has confirmed the piece and the shipping is possible. If not, the hold is released and the buyer is never charged. A card hold lasts about 7 days, so the owner decides within that time.

- **The list:** one tab per status with its count, and a callout under the tabs saying what to do next. Search by reference, buyer, artist or artwork.
- **The sale page:** buyer, artwork, price and split, payment, shipping and tracking, the artist's photos and invoice, documents, and a timeline. A **Status** control sets the next status. Each change asks for confirmation and is logged with date, time and who made it.
- **Proposal:** the system fills in only what it knows for sure: the card authorized at checkout, and a payment link paid. Everything else is the owner's click. Carrier tracking can suggest "Delivered", but the owner confirms it.
- **Proposal:** each status change offers to send the buyer's email for that step, so the owner can stay silent when needed.

| Status | Artwork shows | Email to the buyer | Can't be set until |
| --- | --- | --- | --- |
| **On hold** (Buy this piece) | Reserved | Order received, payment on hold | — |
| Awaiting payment (inquiry) | Reserved | Offer with bank details or payment link | — |
| Paid | Sold | Payment taken | The owner approved after the artist confirmed, and the capture succeeded; or the payment link was paid, or the bank transfer arrived |
| Packing | Sold | — | — |
| Ready for pickup | Sold | — | All four sets of packing photos are in, and the insurance policy number is recorded |
| Shipped | Sold | Shipped, with tracking | A tracking number is entered |
| Delivered | Sold | Delivered, 14 days to return | — |
| Return window closed | Sold | — | 14 days after Delivered |
| Artist paid | Sold | — | The window has closed and the artist's legal invoice is uploaded |
| Released | Available | Not available, your money is returned | Nothing has been charged |
| Return requested | Sold | Return instructions | Within the 14 days |
| Refunded | Available, or Sold if not returned | Refund sent | — |
| Lost or damaged | Sold | Depends on the case | — |

The "can't be set until" column closes the loopholes: no shipping without packing photos, no artist payment before the window closes or without an invoice.

## Money

The rule for Buy this piece: **authorize at checkout, capture only after the artist confirms.** It's the same rule print orders already follow.

### What the buyer pays

- The price of the piece, which already includes the gallery's commission.
- Shipping: the live quote for the packed box, plus **Proposal:** a buffer the owner sets (for example 10%), because the final box is only known after packing.
- VAT where it applies.
- Outside the EU, import duties, either collected at checkout (DDP) or paid on delivery (DDU). Open.

### Holding and taking payment

- A card hold lasts about 7 days. The plan aims to decide within 2 working days.
- **Proposal:** on day 5 the admin gets an alert. A hold is never left to expire: it's either captured or released.
- If capture fails (card cancelled, hold lapsed), the buyer gets a payment link valid 48 hours. Unpaid, the order is cancelled and the piece goes back to Available.
- **Under the cap:** the same Stripe flow as prints: one payment at checkout, authorized, then captured by the admin.
- **Above the cap:** a bank transfer by default, with the gallery's IBAN and the sale reference, marked received by hand. A Stripe one-time payment link only if the buyer agrees. The piece ships only once the money has arrived.

### Commission and payout

- The artist and their gallerist agree the price buyers pay and enter it (owner, 13 Dec), the same price as anywhere else the piece is sold. The owner approves it with the piece; once on sale, only the owner changes it. The gallery's commission is taken out of that price, as in any gallery, and the artist earns the rest (owner, 13 Dec). This is only for originals: prints keep the commission on top. The artist admin's information page explains this.
- Originals have a general commission rate, set in Admin › Pricing as a percentage of the piece's price and editable for any piece or sale (owner, 12 and 13 Dec). It replaces the 23 Nov rule of a commission negotiated on every sale.
- **Per-piece override (owner, 13 Dec).** On each artwork, a super-admin-only field sets a commission rate for that piece, for example when it is very expensive or complex to handle. Empty means the general rate applies; a value replaces it for that piece. Artists and gallerists never see the field, but they always see, read-only, the rate that applies to the piece and what the artist earns. Set it before approving the piece and tell the artist; open orders keep the rate they were placed with.
- **The artist is paid only once the return window has closed.** Shipping takes 1 to 2 weeks, then the buyer has 14 days to return the piece. The artist's money arrives about one month after the sale.
- **Only against a proper legal invoice** from the artist for their share. No cash, no informal payments. An artist who won't invoice can't sell unique pieces.

### Gallerist cut

Gallerists earn a cut on the unique pieces of the artists they manage, the same way they do on prints (docs/gallerist-cut, approved 4 Dec).

- The cut is a percentage of the **gallery's commission** on the sale. The buyer's price and the artist's earnings don't change.
- **A separate rate for originals** (owner, 13 Dec): each gallerist's percentage on originals is set apart from their percentage on prints.
- The percentage and the cut amount are **fixed when the buyer pays**. A later change of percentage, or a move to another gallerist, never changes a paid sale.
- The cut counts only once the sale is **closed**: delivered, the 14-day window over, the artist paid. It then joins that gallerist's monthly statement, paid by hand.
- A refund before closing cancels the cut. After the gallerist was paid, it comes off their next statement.
- The gallerist sees the date, artwork, artist, percentage and cut. On originals they also see the price, the gallery's commission (rate and amount) and what the artist earns, so the whole split is open to them (owner, 13 Dec: transparency at all times). They never see the buyer's personal details.
- **Artists never see the gallerist's cut** (owner, 13 Dec): not the percentage, not the amount, nowhere in their admin, emails or statements. It is between the gallerist and the owner. Artists see only the gallery's commission rate on their piece and what they earn.
- An inquiry sale with a negotiated commission: the cut is the percentage of that negotiated commission.

### When money goes back

| Moment | What happens | Stripe fee |
| --- | --- | --- |
| Before capture (artist declines, can't ship, buyer cancels) | Hold released, never charged | None |
| After capture, before collection | Full refund | Kept by Stripe |
| Damaged or lost in transit | Refund or repair, claimed from the shipping insurance | Kept by Stripe |
| Returned within the legal window | Refund after the piece is back and checked | Kept by Stripe |

### Tax and fraud

- VAT on originals: standard VAT or the margin scheme (REBU) is for the gestor to decide before the first sale (Q-U7).
- **Proposal:** a Stripe Radar rule to review by hand every order over about €1,000, and 3D Secure on every card payment.

## Shipping

Shipping runs directly through DHL Express and its API (MyDHL API), once DHL has approved the account for art (owner, 13 Dec: Easyship refuses unique pieces): live quotes at checkout, then the label, pickup and tracking once the piece is packed. The artist packs, and the courier collects from the artist.

### Quote at checkout

- The carrier's rates API prices a parcel from its dimensions, weight, origin and destination. Whether DHL's can also return import taxes and duties (DDP or DDU) is to confirm with DHL.
- At checkout the box doesn't exist yet. **Proposal:** the box is worked out from the piece's size and weight plus its packing type. For example, an unframed canvas adds 10 cm per side and 1.5 kg. The packing guide holds these numbers.
- Origin: the artist's pickup address. Destination: the buyer's address.
- The quote plus the shipping buffer is what the buyer pays.

### Instant quote logic (carrier API: DHL Express)

The Buy now wizard's shipping price comes from the carrier's live rates (DHL Express, MyDHL API), called from the server only, the same way Google Places is (the token never reaches the browser). The steps below hold for any carrier; the exact calls are checked against DHL's API docs once the account is open.

**The call:** `[[DHL Express's rating endpoint in MyDHL API, with the gallery's account credentials, from the server only. DHL provides test credentials with the account; real rates from each artist country are checked in production before launch`](https://developers.easyship.com/docs/how-to-get-shipping-rates)](https://developers.easyship.com/docs/sandbox).

**Steps, each time a buyer reaches "Your total":**

1. **Check eligibility first, before calling the carrier:** status Available, Buy now shown, buyer's price at or under the cap, buyer's country on the published list, artist's country accepted, no open order on the piece. Any no: no quote, Inquire to buy instead.
2. **Build the packed box** from the piece: its height, width, depth and weight, plus the packing allowance for its packing type (a table in the owner's settings, the same numbers as the packing guide). Sent as `parcels[].box` (cm) and `total_actual_weight` (kg).
3. **Describe the contents** for customs: `description` "Original artwork: {title} by {artist}", the HS code by kind (9701 paintings and drawings, 9703 sculptures; to confirm with the gestor), `declared_customs_value` = the buyer's price of the piece, `declared_currency` EUR.
4. **Addresses:** `origin_address` = the artist's private pickup address; `destination_address` = what the buyer typed, validated first. Units cm and kg.
5. **Duties:** `incoterms` DDP or DDU, the owner's choice still open. With DDU, `calculate_tax_and_duties` returns estimates to show the buyer; with DDP, the charges are added to the total.
6. **Pick the service** from the returned `rates`: only courier services the owner has approved for art (a list in settings, by `courier_service.id`), that offer a pickup at the artist's address, then the best `value_for_money_rank`. None left: Inquire to buy.
7. **Price shown to the buyer:** the rate's `total_charge` (plus DDP charges), plus the owner's shipping buffer, rounded up to the euro. The delivery window comes from `min_delivery_time` and `max_delivery_time` plus the preparation days.
8. **Save the quote** with the order: service id, amounts, box, time. It's valid for 30 minutes; at payment, an older quote is fetched again, and a change is shown before the buyer pays.

**When it fails:** The carrier's API errors or takes more than 8 seconds: "We can't calculate shipping for this piece right now", with Inquire to buy and the buyer's details kept. Never a guessed price.

**Limits and cost:** identical requests (same piece and destination postcode) are reused for 15 minutes; each IP is rate-limited with the existing limiter; a daily ceiling caps calls, as for Google Places.

After approval (admin): once the packing photos are approved, the label is bought with The Art Room as shipper, the artist's studio as pickup address and signature on delivery, the Secursus cover is bought for the parcel, and the pickup is booked (exact calls per the carrier's API). Before buying the label, the rate is fetched again with the real packed box; a difference above the buffer goes to the owner.

**Tracking:** `the carrier's tracking (DHL's tracking API or push notifications, to confirm) fills` in tracking and suggest Shipped and Delivered; the owner confirms each status.

**Settings needed:** API token (sandbox and production), approved courier services, packing allowances per packing type, shipping buffer %, quote validity, daily ceiling.

### After packing

- The artist enters the real box size and weight, with photos. The system asks for a new quote.
- **Proposal:** a difference within the buffer is absorbed by the gallery. Above it, the admin decides: absorb it, or ask the buyer before capture.
- The admin buys the label and books the pickup from the order. Tracking goes to the buyer.

### Insurance

**Decision (owner, 14 Dec): originals are insured with Secursus, parcel by parcel.** Secursus is run by Figural, a French insurance broker (ORIAS 18002684) allowed to work across the EU; the policy is underwritten by Generali IARD. Price: exactly **1% of the insured value per parcel**, no subscription or annual fee. Confirmed by Secursus's email of 14 Dec and its [terms](https://www.secursus.com/en-gb/terms-and-conditions/) (checked 14 Dec):

- **Insured value = the sale price on the gallery's invoice**, with proof of payment. The invoice must be dated within two months of pickup and the amounts must match exactly. So every sale needs The Art Room's invoice before it ships, which makes the VAT question a blocker for the first shipment.
- **The Art Room is the seller on the invoice and the shipper on the label**, also when the artist is in another country. The artist's studio is the pickup (and return) address. Only the shipper can buy the cover, no later than the day of shipment.
- **Departure countries** (where an artist can sell an original automatically): the US, Europe and the UK, domestic and international. Canada, Japan, South Korea, Switzerland, Singapore, Australia, Hong Kong, Norway, New Zealand and Israel: international shipments only. Anywhere else (for example Mexico or Venezuela): not covered, so no automatic sale; only the manual exception, at the buyer's risk.
- **Destinations:** worldwide except countries at war or under embargo and the African continent. The published delivery list for originals stays inside this.
- **Fragile pieces need Secursus's written approval of the packaging before shipping:** sculptures, and works with glass, ceramic, porcelain, mirror or other fragile parts (a framed work under glass included). To avoid any wait after a sale, this approval is obtained when the piece is listed, before the owner approves it, not after it sells.
- **Packing:** new, double, rigid packaging, with nothing outside revealing the contents, the value or a firm's name (no gallery branding on the box). The artist may pack. Photos of the work and of the packed parcel before every pickup.
- **Delivery:** signature on delivery, always, with the buyer's phone number on the label. Never a safe place, neighbor, mailbox, parcel shop or locker: cover ends if the parcel is left unsigned.
- **Damage:** the buyer writes any visible damage on the courier's delivery slip before signing; signing without reservations waives the claim. The gallery files in its Secursus account within 14 days of pickup, with the documents within 3 days of delivery. Buyers report within 48 hours of delivery, which leaves the gallery a day. A repair needs Secursus's approval of the estimate first.
- **Not covered:** inadequate packing, inherent vice, damage that existed before shipping (hence the condition report and photos at listing), scratches, scuffs and other cosmetic damage (to confirm how this applies to artworks), and anything after delivery. Any amount the carrier pays is deducted from Secursus's payout.
- **Returns after delivery** (a change-of-mind return) are not covered unless Secursus agrees in writing. To settle with Secursus before launch.
- **Limit:** €100,000 per day per carrier for the gallery, far above its sales.
- **No API at first:** for 5 to 10 parcels a month the owner insures each parcel on secursus.com and pastes its reference into the sale record. Their API (docs.figural.com) can come later.
- **To confirm with Secursus:** that a DHL Express label works like the Easyship one in their email; insuring change-of-mind returns; how "scratches and cosmetic damage" applies to artworks; damage found inside an undamaged box after signing.

**Decision (owner, 14 Dec): the gallery pays the insurance, out of its commission.** Under EU consumer law the seller carries the risk until delivery, so the cover protects the gallery more than the buyer. At 1% of the price it is always 4% of a 25% commission (€14.50 of €362.50 on a €1,450 piece), and less with a higher override. Buyers see no insurance charge: checkout, emails and the invoice say "Insured for its full value, door to door: included". The sale record shows it as a gallery cost ("Gallery keeps"). If Secursus agrees to insure change-of-mind returns, that premium can be part of the buyer's return cost.

**The buyer's invoice** (issued by The Art Room Gallery SL when the payment is taken, so always before pickup and within Secursus's two months): the artwork line (title, artist, year, "original, unique work", medium, size), which is the insured value; shipping (DHL Express, door to door, signature on delivery) at cost, never commissioned; VAT per line as the gestor decides, or the export exemption with its legal reason outside the EU; total; payment method and date (Secursus's proof of payment); the order reference. A refund gets a corrective invoice, never a deleted one. The artist invoices the gallery for their share separately.

**Decision (owner, 14 Dec): an original and prints are always separate purchases.** They differ in timing (a print goes to production, an original is held until the artist confirms), shipping (the print lab or the artist's studio), returns and records (a print order or a sale record), so one combined payment would be fragile. The cart is for prints only; an original never goes in it, and Buy now opens its own checkout. Made clear to buyers everywhere: on the artwork page under Buy now ("Bought on its own: originals don't go in the cart"); in the cart's title ("Your prints"); at Buy now step 1 when the cart holds prints ("Your 1 print stays in your cart, for a separate checkout"); and on the on-hold page ("You still have 1 print in your cart", with Check out your print). The second checkout reuses the name and address from the first in the same session. Two orders, two emails, two trackings. Later, if buyers often buy both: one checkout page taking two separate payments.

- **Carrier cover doesn't protect originals: DHL's own liability is limited, and Easyship (dropped 13 Dec) excluded them outright.** Its terms exclude "Fine Art: unique or one-of-a-kind artworks, including paintings, sculptures, and drawings" ([terms](https://www.easyship.com/legal/insurance-terms-and-conditions)). Prints are not excluded.
- Originals are insured separately: with Secursus, never by the carrier's own cover (owner, 12 and 14 Dec). Its packing and proof requirements go into the packing guide and the contract.
- Whatever the insurer, claims need proof: condition photos before packing, photos of each packing layer and the sealed box, the buyer's unpacking photos and video, and the courier's damage report.
- Carriers restrict artwork on their own: FedEx lists artwork as restricted, and several DHL parcel services refuse it. Each courier's rules must be checked before it's offered for originals.

### Easyship: what it offered (checked 12 Dec 2026; dropped 13 Dec, kept as history)

| Topic | Finding | What it means for The Art Room |
| --- | --- | --- |
| API | Version 2024-09: rates, shipments and labels, pickups, addresses, boxes, taxes and duties, insurance, tracking, webhooks, returns ([reference](https://developers.easyship.com/reference/introduction)) | Covers every step the plan needs: quote, label, pickup, tracking, return label |
| Plans | Free, Plus, Premier, Scale. Rates at checkout from Plus; taxes and duties shown at checkout from Premier; **shipping from multiple locations only on Premier and Scale** ([plans](https://www.easyship.com/plans)) | Each artist's studio is a different pickup address, so Premier at least |
| Countries you ship from | Easyship's own discounted rates only from Australia, Belgium, Canada, France, Germany, Hong Kong, Netherlands, New Zealand, Singapore, the US and the UK. From Spain, Italy, Austria, Portugal and most of Europe you must **link your own courier account** to print labels ([list](https://support.easyship.com/hc/en-us/articles/19262777924626-Countries-You-Can-Ship-From-With-Easyship)) | The gallery is in Spain and some artists are in Austria. The Art Room would need its own DHL Express or UPS business account, linked to Easyship |
| Own courier accounts | UPS, FedEx, DHL Express and others can be linked; their services then appear in the same rate, label, tracking and pickup calls ([BYOC](https://www.easyship.com/developers/bring-your-own-carrier-account-api)) | Workable, but the rates are the gallery's own, not Easyship's discounts |
| Insurance | Up to USD 10,000, **fine art excluded**, claims within 90 days, packing must meet the carrier's rules | Fine for prints, not for originals |
| Insurance cost | 1% domestic, 1.5% international of the declared value ([insurance](https://www.easyship.com/insurance)) | For prints only |

**Decision (owner, 13 Dec): no Easyship.** Easyship confirmed that its policy refuses unique pieces, and the other multi-carrier services (Packlink, Sendify, DPD and others) refuse art too; UPS lists works of art as prohibited. Shipping goes directly through **DHL Express**, which carries works of art once it has approved the account in writing. The request was sent on 13 Dec and DHL will call. If DHL says no, shipping of originals is manual (the owner books each shipment by hand) until another carrier is found. The table above is kept as history.

**DHL's limits to settle in writing (checked 13 Dec):**

- **Irreplaceable items are prohibited.** DHL's list bans "any item that is not commonly available", while works of art are only restricted (allowed with approval). Every original is one of a kind, so DHL must confirm in writing that originals by living artists, insured separately, fall under the art approval and not under this ban. Without that, DHL's cover and refunds don't apply.
- **A value cap.** DHL UK bans works of art over £5,000 each for senders without an account; account holders can ship them with DHL's prior approval. Spain's figure is to confirm. Parcels can also be opened or X-rayed for inspection, so the packing guide must allow for it. Buy now (up to €2,000) fits. Inquire to buy sales above DHL's cap need DHL's special approval or a fine-art shipper, case by case.
- **Size and weight.** Large or heavy pieces may need DHL's heavyweight service or a crate. Proposal: Buy now only for pieces that fit a standard DHL Express parcel; larger ones are Inquire to buy.

**From DHL's artwork shipping guide (13 Dec), for the build and the packing guide:**

- Customs papers for every shipment leaving the EU: a commercial invoice with a precise description (medium, artist, size, not just "artwork"), the real sale price as declared value (never lower to save duties), and the right customs code (paintings and drawings are not the same code as sculptures). The system fills these from the piece's fields.
- Shipping is charged on the larger of the real weight and the volume weight (length × width × height in cm ÷ 5,000), plus oversize surcharges. The quote must use the packed box size, which is why the packing type matters.
- DHL recommends custom crates for valuable, fragile or oversized pieces, and condition photos before shipping: the packing photos the artist already uploads.
- DHL's own extra value protection exists only for eligible art; the gallery's separate policy stays the cover.

### Insurance for originals: options (researched 12 Dec 2026)

Chosen (owner, 14 Dec): Secursus, per parcel (see Insurance above). Arta and Convelio were ruled out (12 Dec: too expensive); an annual policy through a broker is no longer needed. The options below are kept as history.

| Option | How it works | Fit | To check |
| --- | --- | --- | --- |
| **Arta Shipping Protection** | Ruled out by the owner: too expensive. Per-shipment "all risks" cover, quoted and booked by API, also for shipments the seller packs and ships with their own carrier ([terms](https://www.arta.io/legal/arta-transit-insurance), [policies](https://manual.arta.io/guides/insurance/transit-insurance/policies)) | Close to this plan: its self-ship rules ask for photos or video of the packing and of the labelled box, a scanned handover to the carrier, no drop boxes, and no "art" on the outside | Available for a Spanish seller and EU routes? Premium? Claims must be reported within 7 days of delivery |
| **A gallery policy from a fine-art insurer** | An annual policy for an art dealer, extended to transit of works sold until delivered, placed through a broker. In Spain: Hiscox ([art dealers](https://www.hiscox.es/sites/spain/files/2021-10/DPID%20Hiscox%20Art%20Dealers_0.pdf)), AXA XL, Chubb; brokers such as [Howden](https://www.howdengroup.com/es-es/producto/obras-de-arte-y-especies/seguro-de-bellas-artes) | One policy for everything, including works the gallery holds and the return trip | Does it cover works the gallery sells but never holds, shipped from the artists' studios in other countries? Annual premium? |
| A one-off transport policy per shipment | Bought for each transfer | Simple for rare, high-value inquiry sales | Indicatively from about €100 per transfer ([Roams](https://roams.es/seguros/seguro-obras-arte/)): too costly for each €2,000 piece |

Whichever is chosen, the policy must cover:

- From pickup at the artist's studio to the buyer's door, in every country on the published list.
- **The return trip** when a buyer uses the 14 days. A known case: a work sold online was damaged on its way back after a change of mind, with nobody insuring it ([Fieldfisher](https://res.cloudinary.com/fieldfisher/image/upload/v1603279677/PDFs/DR/Art_insurance_-_top_tips_for_avoiding_claim_catastrophes_rfpsol.pdf)).
- Packing done by the artist, with the gallery's guide and photos as the proof.

Secursus's deadlines set how fast buyers must report damage: documents within 3 days of delivery, the claim within 14 days of pickup. **Decided (13 Dec):** buyers report within 48 hours of delivery.

### No original ships uninsured

The owner runs the gallery alone and can't absorb a refund of several thousand euros. Insurance is therefore a hard rule, enforced by the system, not a choice per sale.

- **No launch without it.** Buy now and Inquire to buy stay off until the gallery's Secursus account is open.
- **No shipment without it.** A sale can't reach Ready for pickup until its Secursus cover is bought (1% of the value, on secursus.com) and its reference is on the sale record. A return trip after delivery needs Secursus's written agreement before a return label is issued.
- **Manual deliveries** (buyer collects, artist delivers or ships with their own service) are the only exception, because the risk sits with the buyer or the artist, in writing, before payment.

The money rules already limit what a refund can cost the gallery, as long as they're followed:

| What goes wrong | Who pays the buyer back | What the gallery loses |
| --- | --- | --- |
| The piece isn't available, or can't ship | Nobody: the money was only on hold | Nothing |
| The buyer returns it within 14 days | The buyer's own money, still held: the artist isn't paid until the window closes | Shipping already spent, unless the buyer pays the return as stated |
| Damaged in transit, packed properly | The insurer | Possibly the deductible and fees |
| Damaged because of bad packing | The buyer's money, still held; the artist isn't paid | Shipping and fees |
| Lost in transit | The insurer | Possibly the deductible and fees |

The gallery is only exposed if an artist is paid before the window closes, or a piece ships uninsured. Both are blocked by the system.

### Limits

- **Pieces that are too delicate, or too complex to pack or ship, are not sold as unique pieces at all.** No art shipper, no special handling. The admin approves each piece before it goes on sale, and refuses these.
- **Artists living in countries where customs is difficult or couriers are unreliable don't sell unique pieces.** The owner keeps the list of artist countries that are accepted. An artist elsewhere can still sell prints, and sell an original manually when the owner agrees (see The manual option).
- Artists shipping across the EU border, in either direction, need customs documents. The carrier generates them with the label.
- The countries where buyers can have an original delivered are published, as they are for prints: the same "Where we ship" window at checkout and a list on the How to buy page. The list is the owner's setting, its own for originals. The 38 print countries are a natural starting point, but originals may need a shorter list.

### The manual option

Every original can always be sold manually, through Inquire to buy, when the owner agrees. It covers what the automatic flow can't: a buyer in the artist's own country who collects the piece, or an artist who ships it with a service they know and trust. The owner decides each case.

| Delivery | Example | Who carries the risk |
| --- | --- | --- |
| DHL Express, as in the automatic flow | A large piece in a covered country | Insurance, if packed following the guide; otherwise the artist |
| The buyer collects | Buyer and artist both in Venezuela | The buyer, from the handover |
| The artist delivers in person | Same city | The artist, until the handover |
| The artist ships with their own service | A courier the artist trusts | The artist, until delivery |

- The sale record says which delivery was chosen, and the risk line is shown to both buyer and artist before payment.
- Payment always arrives before the handover or the shipment.
- The certificate and the thank-you letter go with the piece in every case.
- **Proposal:** a collection or hand delivery ends with a short handover note signed by the buyer, uploaded to the sale record, which counts as Delivered.
- **Proposal:** the artist's condition photos are still required before any handover.
- An in-person collection after an online agreement may still count as a distance sale, with the 14-day right. To confirm with the lawyer.

## Artists

Artists keep their pieces in their studio until sold, then confirm, pack and hand them to the courier. Each of these duties needs to be in their agreement and in the tools they use.

### What artists agree to (Proposal)

- Answer an order within 48 hours: available or not, and the date the piece can be packed.
- Never sell the piece cheaper anywhere else (no exclusivity, owner 13 Dec). If it does sell elsewhere, mark it Sold within 24 hours.
- Pack following the gallery's packing guide and upload the required photos before pickup.
- Be at the pickup address on the booked day, or rebook through the gallery.
- Keep the piece's details true: size, weight, materials, condition. Invoice The Art Room legally for their share of every sale.
- Be solely responsible for proper packing. If a piece arrives damaged because it wasn't packed properly, the buyer gets their money back and the artist is not paid. This is written into the contract.

### How artists are asked

- An email with two buttons, **Yes, it's available** and **No, it's gone**, plus the same task in the studio dashboard.
- Reminders at 24 hours. At 48 hours the admin is alerted and decides.
- **Proposal:** once a month, every piece with Buy shown gets a "still available?" check. Unanswered within 7 days, Buy is hidden until the artist confirms.

### The packing guide

One page per packing type: works on paper, unframed canvas, framed work with glazing, sculpture. Each page gives:

1. Materials: acid-free tissue, bubble wrap, corner protectors, double-wall box or crate.
2. Steps, in order, with photos.
3. How much the packing adds to size and weight (this feeds the checkout quote).
4. Glass: replaced by acrylic, or taped in a cross, before shipping.
5. Labels and the certificate of authenticity placed inside.

### Photos the artist uploads to the order

- [ ] Condition: front, back, the four corners, any existing marks
- [ ] Each packing layer
- [ ] The sealed box, with the label side visible
- [ ] The box on a measuring tape and a scale

The pickup can't be booked until all four are in.

### Certificate of authenticity

Every unique piece, photographs sold as originals included, ships with a certificate of authenticity signed by the artist.

1. **The gallery generates it** from a template designed with The Art Room's logo and identity, filled in automatically from the sale.
2. **It's emailed to the artist** with the order, once payment is taken.
3. **The artist prints it, signs it by hand, and puts it in the parcel.** Nothing else to prepare.

What the certificate shows: The Art Room's logo, the artwork's image, title, artist, year, materials, size, "Unique work", the sale reference and date, and the artist's signature line.

- **Proposal:** a photo of the signed certificate is uploaded with the packing photos, so there's proof it went in the box.
- **Proposal:** the buyer also gets a digital copy of the signed certificate by email after delivery.
- **Proposal:** a short verification code on the certificate, checkable on the website, so a future owner can confirm it's genuine.
- The certificate template is designed with the other screens.

### Thank-you letter from the gallery

The parcel also holds a thank-you letter to the buyer, on behalf of The Art Room, as prints already include a personal letter from the gallery.

- It's generated from a template with the gallery's identity, personalised with the buyer's name, the artwork and the artist.
- It's emailed to the artist together with the certificate, in the same message: print both, sign the certificate, put both in the parcel.
- **Proposal:** the packing checklist for the artist ends with "Certificate signed and thank-you letter inside".
- The letter's wording and design are part of the design work.

### Guidance in the artist's admin

An artist must see, in their own pages, everything they need to do before a unique piece can go on sale, and what they'll have to do once it sells.

**In the Sell as unique piece section**, a readiness checklist above Start selling. Start selling stays disabled until every line is ticked. An artist in a country that isn't accepted never sees the checklist: the section says plainly that originals can't be sold from there, and that prints can. The checklist:

- [ ] Unique-piece terms accepted (once per artist: never cheaper elsewhere, response times, packing, liability)
- [ ] Pickup address and invoicing details set (once per artist, private). The artist must be able to issue a legal invoice.
- [ ] Price, materials, size and weight filled in
- [ ] Packing type chosen
- [ ] Photos of the piece in Supplementary media, labelled by view: front, back, a detail, and one showing scale. A short video recommended. Then The Art Room approves the piece, every piece, before it goes live
- [ ] The packing guide for this packing type read

**Short help under each field**, in plain words. For example under Weight: "The piece alone, without packing. We add the packing from your packing type."

**A "What happens when it sells" panel** in the section: the same steps the buyer sees, from the artist's side. Confirm within 48 hours, pack by the agreed date, upload four sets of photos, hand it to the courier, get paid about a month after the sale, once the 14-day return window has closed, against your legal invoice.

**In the Artist Guide** (docs/artist-guide, live since 3.16.4): a new chapter, "Selling an original", plus the packing guide pages. The section and the dashboard link to them.

**In the studio dashboard**: a task list for open sales ("Confirm availability of *Title*", "Upload packing photos"), each with its deadline.

### Information for artists and gallerists

Artists and gallerists get full written guidance on selling originals, in the Artist Guide and the gallerists' help, linked from the Sell as unique piece section. It repeats, in plain words, what the contract says.

| Topic | What it explains |
| --- | --- |
| Timing | Confirm an order within 48 hours. Pack by the date given. Delivery takes 1 to 2 weeks, then the buyer has 14 days to return it. The artist is paid about one month after the sale. |
| When a piece can be sold as an original | The artist lives in an accepted country. The piece isn't too delicate or too complex to pack or ship, and is within courier size and weight limits. All its details and photos are filled in. The artist can issue a legal invoice. The Art Room has approved the piece. |
| Insurance | Insurance pays only for a piece packed following the guide, with all four sets of photos uploaded before pickup. The declared value is the sale price. Claims are made by the gallery, with the artist's photos. |
| The artist's responsibility | The artist alone is responsible for packing. If a piece arrives damaged because it wasn't packed properly, the buyer gets their money back and the artist is not paid. |
| Getting paid | Only against a proper legal invoice, through Payouts, after the 14-day window closes. No cash, no informal payment. |
| Gallerists | The same rules for the artists they manage. Gallerists fill in and complete the pieces' details, photos and Display and care, and are the artists' first contact; the owner sets prices and statuses and approves. **Proposal:** a gallerist sees her artists' open tasks (confirm availability, upload packing photos) and is copied on their reminders, so she can chase them. How the cut is counted and paid. |

## Launch and automation (owner, 14 Dec)

- **No sale of an original until shipping (DHL) and insurance are 100% settled.** Until then a master switch keeps originals off for buyers: artists and gallerists prepare and send pieces, the owner approves them, buyers see nothing (no menu item, no page, no price, no button). On launch day the switch goes on and the Originals page opens full; the announcement follows.
- **Before launch, each current artist is invited to prepare one or two originals**, so the page never opens empty.
- **One set of rules for everyone, checked by the system.** No special deals or per-artist conditions: one agreement accepted in the studio; eligibility, required fields and photos checked by the software; packing guide and photo checklist per packing type; deadlines, reminders and automatic release; generated documents (certificate, thank-you letter, customs papers, invoice); automatic payouts. The commission override is the owner's only per-piece exception.
- **At launch, Buy now is for flat works only** (paintings, drawings, photographs, works on paper). Sculptures and works with glass, ceramic or other fragile parts are Inquire to buy, because the insurer approves their packing piece by piece. They open later.
- **The owner's manual steps per sale, at most three:** approve the piece, approve the sale once the artist confirms, glance at the packing photos before pickup.

## Buy now: what must pass before Pay

The buyer learns at step 2, as soon as they choose their country; the Pay button exists only on step 3, and only when every check passes. The server checks everything again right before the card is authorized.

| Check | If it fails |
| --- | --- |
| Originals on sale (master switch on) | No Buy now anywhere |
| Piece Available, Buy now shown, price at or under the cap | Inquire to buy only |
| Pickup country (the piece's own, else the artist's) covered by the insurer | Inquire to buy only |
| Domestic: the pickup country is covered for international shipments only and the buyer is in the same country | "We can't deliver within \[country\] online", with Inquire to buy |
| Buyer's country on the published delivery list and not excluded by the insurer (Africa, war, embargo) | "We don't deliver to \[country\]" |
| Flat work (launch rule) | Inquire to buy only |
| Size and weight within the carrier's limits | Inquire to buy only |
| The carrier returns a live rate for the route | "We can't calculate shipping right now", with Inquire to buy |
| Quote still valid (30 minutes), price unchanged | Recalculate, or show the new price to accept |

## Inquire to buy: from inquiry to payment

**The form asks:** name and email (required); delivery country and city or postcode (required: without them the route, the insurance and the shipping can't be checked); optional phone, message, company name and VAT number (for a business invoice), and a date they need it by. The piece, its price and status, and the time are filled in automatically. The inquiry shows the owner at a glance whether the route works (insurer, carrier, domestic rule).

**The flow:**

1. The owner checks the route and asks the artist to confirm (the same Confirm / Not available email as Buy now). There is no card hold here, so the artist confirms before any offer.
2. The owner sends an offer from the sale record: price, shipping (carrier quote), VAT, total, valid 5 days. The piece shows Reserved meanwhile.
3. The buyer pays by bank transfer (the default above the cap: the gallery's IBAN with the reference, for example UP-0042; marked paid by the owner when the money is in the account) or by a Stripe payment link (card or PayPal, marked paid automatically).
4. Paid: the piece is Sold, and the sale follows the same path as Buy now: invoice, packing, insurance, pickup, delivery, 14 days, payouts.
5. No payment within 5 days: the offer expires and the piece is Available again, automatically.

## Fraud protection

An authorized card payment is real money held for the gallery: a card with no funds fails at checkout, and a card that expires after authorization doesn't matter. The real risks, and the rules against them:

- **Stolen cards and chargebacks** (the main risk). 3D Secure on every card payment (mandatory for most EU cards; when the buyer passes it, fraud liability usually moves to their bank). Stripe Radar rules: flag or block payments where the card's country, the delivery country and the buyer's location don't match, and high-risk scores. The owner approves every sale anyway and releases the hold if anything looks wrong. No delivery to forwarding companies, PO boxes, parcel shops or lockers; signature on delivery always.
- **"Never received" or "not as described" disputes.** The evidence is kept with each sale: the carrier's signed proof of delivery, the listing photos and condition report, the terms the buyer accepted, and the 48-hour damage report with the unpacking video.
- **Bank transfers.** Ship only when the money is in the gallery's account, never on a screenshot. Overpayment trick: never refund a difference to another account; refunds only go back the way the money came.
- **Return scams** (another piece, damage caused by the buyer, an empty box). The returned piece is inspected before the refund (EU law allows waiting until it is back), against the listing photos with unique details (the back, the signature, a label); damage caused by the buyer is deducted.
- **Fake emails changing bank details.** The gallery's IBAN appears only on its invoice and order page, and every email says it never changes by email. An artist's payout details change only in their studio, with a confirmation email.
- **Bots testing stolen cards.** Stripe Radar and the site's rate limits on the checkout.
- **An artist selling the same piece twice.** The Confirm availability step, and the agreement's duty to report a sale elsewhere at once.

## Edge cases and loopholes

Each case has a rule, so nothing is decided on the spot. All rules here are **Proposals** until the owner agrees.

| Case | Rule |
| --- | --- |
| Two buyers check out the same piece at once | The first payment authorized reserves it. The second sees Reserved before paying, and is refused at submit if it slipped through. |
| A buyer abandons checkout | No hold without an authorized card. Nothing is reserved until then. |
| The artist sold the piece elsewhere while Buy was shown | Release the hold, apologise, suggest similar works by the artist. A second time: Buy hidden for that artist's pieces until the owner restores it. |
| The artist doesn't answer | Reminder at 24 hours, admin alert at 48. The admin releases the hold before day 7, never lets it lapse. |
| Capture fails | A 48-hour payment link to the buyer. Unpaid: cancelled, piece back to Available. |
| The packed box is larger or heavier than estimated | Re-quote. Within the buffer: the gallery absorbs it. Above: the admin decides, before capture where possible. |
| The courier misses the pickup, or refuses the parcel | Rebook, or another courier from the same quote. The buyer is told the new date. |
| Damaged in transit | The buyer sends photos and video of the unpacking: the only proof accepted. Without them, no damage refund. Insurance claim with the artist's photos. Refund or repair, as the buyer chooses. If the packing broke the guide, the artist isn't paid. |
| Lost in transit | Insurance claim, full refund to the buyer. Piece marked Lost, not Available. |
| The buyer withdraws within the legal window | No reason needed. The buyer pays the return, as stated before purchase. Piece repacked in the original packing, refund (including the outbound shipping) once it's back and checked, within 14 days of the request. |
| The buyer refuses to pay duties (DDU) | The parcel comes back. Return costs deducted from the refund, as stated in the terms. |
| The price changes while an order is open | The order keeps the price at checkout. |
| The admin hides Buy or marks Sold during a checkout | The server checks every rule again at submit. |
| The artist edits the piece during an order | Price, size, weight and status are locked while an order is open. |
| The buyer types a wrong address | As for prints: the buyer bears the cost of a failed delivery. |
| Fraud or a stolen card | 3D Secure on every payment. Orders over about €1,000 reviewed by hand through Stripe Radar. |
| The artist leaves the gallery mid-order | Full refund if the piece can't ship. Covered in the artist agreement. |
| The buyer wants to collect in person | Inquire only. |
| A cart with a print and an original | Not allowed: originals have their own one-piece checkout. |
| The piece hangs in a 3D room | Its info panel shows the same status: Available, Reserved or Sold. |
| Several people inquire while it's Reserved | Each inquiry is stored as a lead. If the sale falls through, they're offered the piece first, in order. |

## Legal and business checks before launch

None of these is code. Each one changes a rule above, so each needs an answer before Buy this piece goes live. No lawyer (owner, 12 Dec): Claude drafts the terms and contracts from the EU and Spanish rules and official model texts, the gestor checks the tax items, and the owner decides. Claude isn't a lawyer, so the drafts follow official models wherever one exists.

| Item | Why it matters | Who |
| --- | --- | --- |
| Right of withdrawal | Prints are made to order and exempt. An original bought online through a checkout usually carries the EU 14-day right to withdraw. The owner's rule: 14 days on every unique piece. The lawyer confirms the terms around it. | Lawyer |
| VAT on originals | Standard VAT or the margin scheme (REBU). Changes the price shown and the invoice. (Q-U7) | Gestor |
| Artist agreement for unique pieces | Never selling the piece cheaper elsewhere (no exclusivity), response times, the artist's sole responsibility for packing (damage from bad packing: the buyer is refunded, the artist isn't paid), legal invoicing, payment about one month after the sale, what happens if the artist leaves | Lawyer |
| Terms of sale for originals | Delivery times, damage reporting window, returns, duties | Lawyer |
| Anti-money laundering | Identification duties for art sales start around €10,000. The cap must stay well below, and inquiry sales above it may need ID checks. | Gestor |
| Insurance | Carrier insurance isn't enough for original art, so the gallery takes out a separate policy for originals: which insurer, what it covers (artist pickup to the buyer's door, EU and non-EU), its packing rules, and its cost | Owner, with DHL Express |
| DHL Express account | A business account for The Art Room Gallery SL with written approval for works of art, collections from artists in other countries (import account), MyDHL API access, negotiated rates. Request sent 13 Dec; DHL will call. | Owner |
| Stripe | Manual capture for a new product type, a Radar rule over about €1,000 | Owner |

### Returns under EU law

An EU consumer who buys an original online can return it within 14 days of delivery **without giving any reason**. "I don't like it anymore" is enough, and the gallery can't ask for a better one. Researched 12 Dec 2026 from the Consumer Rights Directive 2011/83/EU and Spanish consumer guidance. To confirm with the lawyer.

| Rule | What it means for The Art Room |
| --- | --- |
| 14 days from delivery, no reason needed ([Art. 9](https://www.legislation.gov.uk/eudr/2011/83/article/9), [Your Europe](https://europa.eu/youreurope/citizens/consumers/shopping/returns/index_en.htm)) | Any EU consumer can return a Buy now piece, and an Inquire to buy piece sold at a distance. A reason can be asked for, never required. |
| The buyer pays the direct cost of the return, if told beforehand ([Art. 14](https://www.legislation.gov.uk/eudr/2011/83/article/14)) | The terms and the How to buy page say so before purchase. For goods that can't go by post, the expected cost must be stated, at least as an estimate ([Annex I](https://www.legislation.gov.uk/eudr/2011/83/annexes/data.htm)). |
| The buyer is liable for loss of value from handling beyond what's needed to inspect it (Art. 14) | Unpacking and looking is allowed. Hanging, framing or damaging it can be deducted. Condition photos at both ends prove it. |
| Refund within 14 days of the withdrawal, including the original standard delivery cost ([Art. 13](https://www.legislation.gov.uk/eudr/2011/83/article/13/data.html)) | The refund includes the outbound shipping the buyer paid. |
| The refund can wait until the piece is back, or proof it was sent (Art. 13) | The gallery refunds once the piece is back with the artist and checked. |
| If the right isn't explained before purchase, the period runs much longer (Art. 10) | The right, the form and the return cost must appear at checkout and in the confirmation. |
| Made-to-order or personalised goods are exempt ([Art. 16](https://www.legislation.gov.uk/eudr/2011/83/article/16/data.htm?view=plain)) | Originals are not exempt. Prints configured by the buyer likely are. Limited-edition prints in fixed sizes are less clear: worth asking the lawyer. |
| Only consumers, only distance sales | Businesses buying, and sales made in person, have no withdrawal right. |

**Damage is a separate right.** A piece that arrives damaged doesn't conform to the contract. In Spain the legal guarantee is three years, and a defect that appears within two years of delivery is presumed to have existed at delivery ([Spanish consumer office](https://portal-cec.consumo.gob.es/en/informacion-general/compras-online/garantias)). So the rule that unpacking photos and video are the only proof may not hold against a consumer. Asking for them strongly is fine. Refusing a claim without them needs the lawyer's view.

## Build phases

**Proposal:** build in this order. Each phase can ship on its own, and money moves automatically only in the last ones, once the manual flow has been tested on real sales. Designs come first, once this plan has no open points.

1. **Decisions and checks.** This plan settled, the legal checks answered, a DHL Express account approved for art, with API test credentials.
2. **Listing.** The Sell as unique piece section, the artist checklist and help, the data change (a Sell as unique piece flag, one set of size fields). The public artwork page shows the original first, with its status, and Inquire. Originals added to the menu beside Prints.
3. **Inquiry sales in admin.** Stored inquiries, the sale record with its stages, payment links, statuses and timeline, payouts after delivery.
4. **The artist's side of a sale.** Confirm by email and dashboard, the packing guide in the Artist Guide, photo uploads, deadlines and reminders.
5. **Shipping in admin (DHL Express).** Quotes from the sale record, label, pickup booking, tracking, insurance.
6. **Buy this piece.** The one-piece checkout under the cap: eligibility, live quote, authorize, confirm, capture.
7. **Returns and claims.** Return labels, damage claims and refunds driven from the sale record.

## Open questions for the owner

Each answer closes a gap above. Tick one when it's decided, and the plan is updated to match.

### The piece and its price

- [ ] Decided (13 Dec): for originals, the gallery's commission is taken out of the piece's price, so artworks keep the same price everywhere. Prints keep the commission on top.
- [ ] Decided: a default commission for originals, set in Admin › Pricing, editable for any piece or sale.
- [ ] Decided: the cap is €2,000.
- [ ] Decided: under the cap the price is public, to everyone. No surprises.
- [ ] Decided: when Buy now is hidden, Inquire to buy stays. Buyers can always ask about a piece.
- [ ] Decided: the artist fills in the section and presses Start selling. Nothing goes live until the admin approves.
- [ ] Decided: prints of an original can be any edition type.

* [ ] Stopping prints after the original sells: free for open editions, but a limited edition already on sale is locked (price lock, 9 Dec: changes only in an emergency, by the admin). Decided: yes, the artist can end a limited edition early once the original sells.

### Shop and checkout

- [ ] Decided: no Collect. The menu has Originals and Prints as separate items.
- [ ] The published list of countries for originals: which countries exactly. Outside it: no Buy now, only a manual sale the owner agrees to.
- [ ] Duties outside the EU: collected at checkout (DDP) or paid on delivery (DDU)?
- [ ] The shipping buffer: what percentage?
- [ ] The confirmation promise to buyers: 2 working days?
- [ ] Decided (13 Dec): card and PayPal, as for prints. Through Stripe a PayPal payment can be held too: 10 days, which Stripe tries to extend to 20, longer than a card's 7.

### Artists, damage and returns

- [ ] Decided (13 Dec): no exclusivity. As Saatchi Art asks its artists: never sell the piece cheaper anywhere else, and tell us at once if it sells elsewhere.
- [ ] How bad packing is judged: the courier's or insurer's damage report compared with the artist's packing photos? Who decides, and can the artist appeal?
- [ ] Decided (13 Dec): 14-day returns for every buyer, wherever they live, not only where the law requires it. The buyer pays the insured return shipping and any customs costs; the refund follows once the piece is back and checked.
- [ ] Decided (13 Dec): damage is reported within 48 hours of delivery, with the unpacking filmed and photographed.
- [ ] Artists outside the EU: allowed for Buy this piece, or Inquire only?

### Who may sell

- [ ] Decided: every piece needs the admin's approval before it goes on sale.
- [ ] The list of accepted artist countries.
- [ ] What counts as too delicate or too complex: a short written rule (for example glass, unfixed parts, over a set size or weight) so artists know before they apply.

### Gallerists

- [ ] One cut percentage per artist for prints and originals together, or a separate one for originals?
- [ ] Decided: the owner alone controls statuses, prices and approvals on unique pieces. Gallerists help with everything else for their own artists: filling in the details, photos and Display and care, and talking with the artists to get them right and to chase confirmations and packing.

### Launch

- [ ] When to announce: with Inquire to buy only (phase 3), or wait until Buy now works (phase 6)?
- [ ] How many originals must be live before the announcement?

### Insurance

- [ ] Decided (14 Dec): Secursus, per parcel, 1% of the value. Still to settle with them: DHL labels, change-of-mind returns, cosmetic damage on artworks.
- [ ] Is the premium added to the buyer's shipping cost, or paid from the gallery's commission?
