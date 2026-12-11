import { Resolver } from 'node:dns/promises'
import { domainToASCII } from 'node:url'

/**
 * Whether an address's domain can receive mail at all (docs/newsletter N4). Robots type made-up
 * addresses; each email to one bounces and hurts the gallery's standing as a sender. When the
 * lookup itself fails, the answer is yes: a person is never lost to a slow network.
 */
const NOT_THERE = new Set(['ENOTFOUND', 'ENODATA'])

const codeOf = (error: unknown) => (error as { code?: string } | null)?.code ?? ''

export async function canReceiveMail(email: string): Promise<boolean> {
  const domain = domainToASCII(email.slice(email.lastIndexOf('@') + 1))
  if (!domain) return false
  const resolver = new Resolver({ timeout: 2_000, tries: 2 })
  try {
    const servers = await resolver.resolveMx(domain)
    // A single empty server means "this domain takes no mail" (RFC 7505).
    return servers.some(({ exchange }) => exchange !== '' && exchange !== '.')
  } catch (error) {
    if (!NOT_THERE.has(codeOf(error))) return true
  }
  try {
    // No mail server named: mail may still go to the domain's own address (RFC 5321).
    await resolver.resolve4(domain)
    return true
  } catch (error) {
    return !NOT_THERE.has(codeOf(error))
  }
}
