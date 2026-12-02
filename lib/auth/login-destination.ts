export function resolveLoginDestination(role: string | undefined, callbackUrl: unknown, locale: string) {
  const home = role === "staff" || role === "super_admin" ? "/admin" : "/portal"
  if (typeof callbackUrl !== "string" || !callbackUrl.startsWith("/")) return home

  const origin = "https://nilelink.invalid"
  let target: URL
  try {
    target = new URL(callbackUrl, origin)
  } catch {
    return home
  }
  if (target.origin !== origin) return home

  const prefix = `/${locale}/`
  const path = target.pathname.startsWith(prefix) ? target.pathname.slice(prefix.length - 1) : target.pathname
  if (path !== home && !path.startsWith(`${home}/`)) return home

  return `${path}${target.search}${target.hash}`
}
