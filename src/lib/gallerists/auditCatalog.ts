/**
 * The audit log's one list of actions (docs/gallerists G1): every writer (./audit), the page's
 * labels and its Action filter groups read it. Pure, so client code may import it.
 */

/** The page's Action filter, in its order. */
export const AUDIT_GROUPS = {
  impersonation: 'Impersonation',
  locks: 'Takeovers and locks',
  reassignments: 'Reassignments',
  review: 'Review and publishing',
  originals: 'Originals',
  edits: 'Edits',
  gallerists: 'Gallerist management',
  cuts: 'Gallerist cuts',
  prices: 'Prices and unblocks',
  sales: 'Sales of originals',
  newsletter: 'Newsletter',
} as const

export type AuditGroup = keyof typeof AUDIT_GROUPS

export const AUDIT_ACTIONS = {
  'impersonation.start': { label: 'Impersonation started', group: 'impersonation' },
  'impersonation.end': { label: 'Impersonation ended', group: 'impersonation' },

  'lock.takeover': { label: 'Took over editing', group: 'locks' },

  // G6: who manages an artist (from → to); a gallerist's invite, status and own first sign-in.
  'artist.reassign': { label: 'Reassigned', group: 'reassignments' },
  'gallerist.invite': { label: 'Invited as gallerist', group: 'gallerists' },
  'gallerist.make': { label: 'Made a gallerist', group: 'gallerists' },
  'gallerist.invite-cancel': { label: 'Invite canceled', group: 'gallerists' },
  'gallerist.activate': { label: 'Accepted the invite', group: 'gallerists' },
  'gallerist.deactivate': { label: 'Deactivated', group: 'gallerists' },
  'gallerist.reactivate': { label: 'Reactivated', group: 'gallerists' },

  // docs/gallerist-cut: an artist's cut of the gallery commission (from → to, the gallerist).
  'artist.cut': { label: 'Changed the cut', group: 'cuts' },
  // The cut switch: whether a gallerist gets a cut at all (on or off).
  'gallerist.cut-switch': { label: 'Turned the cut on or off', group: 'cuts' },
  // GC4: a gallerist's monthly statement recorded as paid (month, amount, method, reference).
  'gallerist.statement-paid': { label: 'Marked a statement paid', group: 'cuts' },
  // Q-GC4: a deactivated gallerist's negative balance, settled by hand (month, amount, note).
  'gallerist.balance-settled': { label: 'Settled a balance', group: 'cuts' },

  'artist.create': { label: 'Created', group: 'edits' },
  'artist.update': { label: 'Updated', group: 'edits' },
  'artist.delete': { label: 'Deleted', group: 'edits' },
  // docs/unique-sales UQ3: that it changed, never the address.
  'artist.pickup-address': { label: 'Changed the pickup address', group: 'edits' },
  // UQ4: the artist accepted the unique-piece terms (once). `uniqueTermsAcceptedAt` reads it.
  'artist.unique-terms': { label: 'Accepted the unique-piece terms', group: 'edits' },
  'artwork.create': { label: 'Created', group: 'edits' },
  'artwork.update': { label: 'Updated', group: 'edits' },
  'artwork.upload': { label: 'Uploaded', group: 'edits' },
  'artwork.delete': { label: 'Deleted', group: 'edits' },
  'object.raw-upload': { label: 'Uploaded a raw 3D scan', group: 'edits' },
  'object.optimized': { label: 'Uploaded the optimized 3D model', group: 'edits' },
  'exhibition.create': { label: 'Created', group: 'edits' },
  'exhibition.update': { label: 'Updated', group: 'edits' },
  'exhibition.layout': { label: 'Changed the 3D room', group: 'edits' },
  'exhibition.delete': { label: 'Deleted', group: 'edits' },

  'exhibition.publish': { label: 'Published', group: 'review' },
  'exhibition.unpublish': { label: 'Unpublished', group: 'review' },
  'exhibition.publish-changes': { label: 'Published changes', group: 'review' },
  'exhibition.room': { label: '3D room shown or hidden', group: 'review' },
  'exhibition.preview-link': { label: 'Preview link changed', group: 'review' },
  // docs/exhibition-order EO2: the exhibitions shown first on the site.
  'exhibition.feature': { label: 'Featured on the site', group: 'review' },
  'exhibition.unfeature': { label: 'Stopped featuring', group: 'review' },
  'exhibition.featureOrder': { label: 'Reordered the featured exhibitions', group: 'review' },
  // Owner, 2026-12-04: the artist or their gallerist marks it ready, or takes it back.
  'exhibition.mark-ready': { label: 'Marked ready to publish', group: 'review' },
  'exhibition.back-to-draft': { label: 'Moved back to draft', group: 'review' },
  // The first flow's (before 2026-12-04): still in the log.
  'exhibition.submit': { label: 'Submitted for review', group: 'review' },
  'exhibition.approve': { label: 'Approved for production', group: 'review' },
  'exhibition.send-back': { label: 'Sent back to draft', group: 'review' },
  'exhibition.ready': { label: 'Marked ready', group: 'review' },
  'exhibition.back-to-production': { label: 'Back to production', group: 'review' },

  // Written before the link is issued (G5); a raw scan's "like an original download" (G4).
  'original.download': { label: 'Downloaded original', group: 'originals' },
  'original.upload-link': { label: 'Upload link sent', group: 'originals' },
  'original.upload-link-cancel': { label: 'Upload link canceled', group: 'originals' },
  'object.raw-download': { label: 'Downloaded a raw 3D scan', group: 'originals' },

  // docs/price-lock P1: every price set or changed (old → new amount; the size for a limited one),
  // and every unblock (open edition, limited work, limited size).
  'artwork.price': { label: 'Set or changed a price', group: 'prices' },
  'artwork.unblock': { label: 'Unblocked', group: 'prices' },

  // docs/unique-sales UQ4: one piece's own commission (old → new, never the note), its status, and
  // the piece sent for approval.
  'original.commission': { label: 'Changed an original’s commission', group: 'prices' },
  'original.status': { label: 'Changed an original’s status', group: 'prices' },
  'original.submit': { label: 'Sent an original for approval', group: 'review' },
  // UQ5: at which price, and the note it was sent back with.
  'original.approve': { label: 'Approved an original for sale', group: 'review' },
  'original.send-back': { label: 'Sent an original back', group: 'review' },
  // UQ8: the insurer's written approval of how a piece is packed.
  'original.packing-approve': { label: 'Added an approval of packing', group: 'review' },
  'original.packing-remove': { label: 'Removed an approval of packing', group: 'review' },

  // docs/unique-sales UQ2: the commission on originals and the Buy original cap (old → new).
  'pricing.originals': { label: 'Changed the originals’ terms', group: 'prices' },

  // docs/unique-sales UQ11: a sale started, each move (from → to), and the artist paid for it. The
  // sale's own timeline has the rest.
  'sale.start': { label: 'Started a sale of an original', group: 'sales' },
  'sale.move': { label: 'Moved a sale of an original', group: 'sales' },
  'sale.ask-artist': { label: 'Asked an artist again about a sale', group: 'sales' },
  // A gallerist, or an admin, viewing a studio as its artist (UQ21): answered or packed for them.
  'sale.for-artist': { label: 'Acted for an artist on a sale', group: 'sales' },
  'sale.payout': { label: 'Paid the artist for an original', group: 'sales' },
  // An inquiry deleted for good, when who sent it asked (owner, 2026-12-15): on which artwork and
  // when it was asked, never who asked or what.
  'inquiry.delete': { label: 'Deleted an inquiry', group: 'sales' },

  // docs/newsletter N5: how many, never an address.
  'subscribers.delete': { label: 'Deleted subscribers', group: 'newsletter' },
  'subscribers.export': { label: 'Exported the subscribers', group: 'newsletter' },
  'newsletter.send': { label: 'Sent a newsletter', group: 'newsletter' },
} as const satisfies Record<string, { label: string; group: AuditGroup }>

export type AuditAction = keyof typeof AUDIT_ACTIONS
