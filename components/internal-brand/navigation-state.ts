export function isInternalRouteActive(pathname: string, href: string, root: string, search = "") {
  const [target, query] = href.split("?")
  const path = pathname.replace(/\/$/, "")

  if (path !== target && (target === root || !path.startsWith(`${target}/`))) {
    return false
  }

  if (target !== "/portal/profile") return true

  const selectedTab = new URLSearchParams(search).get("tab")
  const targetTab = new URLSearchParams(query).get("tab")
  return targetTab ? selectedTab === targetTab : selectedTab !== "channels"
}
