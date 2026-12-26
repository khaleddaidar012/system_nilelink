/**
 * Constant-time Bearer secret verification for Cloudflare Workers and Node.js.
 *
 * Hashes both candidate and expected values with SHA-256 before `timingSafeEqual`
 * so secret lengths are never leaked through short-circuit comparisons.
 */

import { timingSafeEqual } from "node:crypto"

export async function verifyBearerSecret(
  authorizationHeader: string | null | undefined,
  expectedSecret: string | null | undefined,
): Promise<boolean> {
  const secret = expectedSecret?.trim()
  if (!secret || !authorizationHeader) return false

  const encoder = new TextEncoder()
  const [candidateDigest, expectedDigest] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(authorizationHeader)),
    crypto.subtle.digest("SHA-256", encoder.encode(`Bearer ${secret}`)),
  ])
  return timingSafeEqual(new Uint8Array(candidateDigest), new Uint8Array(expectedDigest))
}
