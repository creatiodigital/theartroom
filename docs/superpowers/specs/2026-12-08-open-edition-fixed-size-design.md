# Open editions: one fixed size (AR-198)

**Status:** waiting for the owner's approval (2026-12-08). Nothing built yet.

## Why

A new artist wants to sell drawings as open editions at one specific size. Today an open edition always offers the
whole range the file can print, and the artist cannot narrow it.

## Decided by the owner (2026-12-08)

- Open editions only. The artist can choose ONE size, within the range the file can print.
- The artist sets one side; the other follows the artwork's aspect ratio.
- The fixed size is the **printed area** only. The buyer still chooses paper, border, frame, passepartout, etc.
- The buyer sees that size, with no size slider or fields.
- The artwork page no longer says Smallest / Largest for such a work.
- It can be unticked at any time, and the work goes back to the standard range.

## What people see

**Artwork editor** (Print sales, open edition, below the price; the same form in the wall view):

    Print size
    [x] Sell in one size only
        Height (cm) [ 40.0 ]  ×  Width (cm) [ 30.0 ]
        Locked to the artwork's aspect ratio. Printable range for this file: 26.7 × 20.0 cm – 80.0 × 60.0 cm.

**Artwork page**

    Open edition print
    40.0 × 30.0 cm

**Configurator**, the Print size step:

    Print size            40.0 × 30.0 cm · no border
      40.0 × 30.0 cm
      The artist offers this work in one size.
      Paper border  ----o-------  (as today)

## Calls made while designing (the owner can change any)

- **Who:** anyone who can edit the artwork (artist, gallerist, admin), also while it is on sale, like the other
  printing options.
- **Ticking it** starts at the smallest printable size, so there is never an empty field. Nothing changes for buyers
  until Save.
- **Price:** "From €…" (artwork page and every grid) and the configurator's opening price are for the fixed size,
  unframed, no border. "From" stays, because a frame costs more.
- **Texts** that tell the buyer to choose a size (the configurator's intro and its Learn more window) leave the size
  out for these works.
- **A cart holding another size** when the artist fixes it: checkout refuses that line with today's message for a
  changed option ("The print size you chose isn't available for this artwork any more…"). The buyer is never charged
  for a size that is no longer offered. After unticking, a cart with the fixed size stays valid. Paid orders are
  untouched.
- **A new image file** keeps the long side and recalculates the other. If the new file cannot print that size, the
  nearest size it can print is used, and the editor shows it.

## Not included

- Several fixed sizes, or an exact sheet (A3): limited editions do that.
- Fixing the border.
- The artwork's photo renders: open editions keep the standard 50 cm print with a 5 cm margin.

## Approaches

1. **Chosen: with the printing restrictions (`Artwork.printOptions`, JSON).** No schema change; both payment paths
   already check it. Every place that rewrites `printOptions` must keep the new value.
2. A new column: same behavior, but a production schema sync before release for no gain.
3. Reusing limited-edition variants: numbered and print-only, so the buyer would lose frame and passepartout.

## For the builder

- Store the long edge only (`fixedLongCm`, 0.1 cm grid). The short side is derived from the original's pixels, and
  gives back the exact side the artist typed.
- ONE helper resolves the size for the editor, the artwork page, the From price, the configurator and checkout.
- `SALE_SELECT` gains `printOptions`; it must not reach the client.
- The size in a "back from the cart" URL never overrides the fixed size.
- Check on the server in `findConfigRestrictionClash`, so the single-print and cart paths both get it.
- One e2e spec: the fixed size shows with no slider, another size is refused at checkout, unticking restores the range.
