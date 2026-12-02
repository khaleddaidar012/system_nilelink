export const portalRequestServiceKeys = [
  "sea_freight",
  "air_freight",
  "land_freight",
  "customs_clearance",
  "warehousing",
  "inland_transportation",
  "general_inquiry",
] as const

export function selectedPortalRequestServices(values: string[]) {
  const allowed = new Set<string>(portalRequestServiceKeys)
  return [...new Set(values)].filter(key => allowed.has(key))
}

export function portalRequestServiceQuery(values: string[]) {
  const params = new URLSearchParams()
  for (const key of selectedPortalRequestServices(values)) params.append("services", key)
  return params.toString()
}
