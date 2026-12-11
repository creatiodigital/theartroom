/**
 * Who a request really reaches, for the newsletter's limits only (docs/newsletter N4): many
 * spellings land in one inbox, and one visitor can own millions of addresses. The list keeps the
 * address as it was typed. Pure, so the rules are testable.
 */

const GMAIL = new Set(['gmail.com', 'googlemail.com'])

/** Big mail providers: many people share the domain, so it says nothing about one inbox. */
const SHARED = new Set([
  ...GMAIL,
  'aol.com',
  'gmx.com',
  'gmx.de',
  'hotmail.com',
  'icloud.com',
  'live.com',
  'mac.com',
  'me.com',
  'msn.com',
  'outlook.com',
  'proton.me',
  'protonmail.com',
  'web.de',
  'yahoo.com',
])

const split = (email: string) => {
  const at = email.lastIndexOf('@')
  return { local: email.slice(0, at), domain: email.slice(at + 1) }
}

/** `name+anything@` is `name@`, and Gmail also ignores dots. */
export function inboxOf(email: string): string {
  const { local, domain } = split(email)
  const name = local.split('+')[0] || local
  return GMAIL.has(domain) ? `${name.replace(/\./g, '')}@gmail.com` : `${name}@${domain}`
}

/** A domain that may be one person's (every name at it can reach one inbox); null for a shared one. */
export function privateDomainOf(email: string): string | null {
  const { domain } = split(email)
  return SHARED.has(domain) ? null : domain
}

/** One visitor's network: an IPv6 connection owns a whole /64, so only its first half counts. */
export function networkOf(ip: string): string {
  if (!ip.includes(':')) return ip
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)
  if (mapped) return mapped[1]
  const [head, tail] = ip.split('%')[0].split('::')
  const start = head.split(':').filter(Boolean)
  const end = (tail ?? '').split(':').filter(Boolean)
  const zeros = Array<string>(Math.max(0, 8 - start.length - end.length)).fill('0')
  const groups = tail === undefined ? start : [...start, ...zeros, ...end]
  return `${groups
    .slice(0, 4)
    .map((group) => group.toLowerCase().replace(/^0+(?=.)/, ''))
    .join(':')}::/64`
}
