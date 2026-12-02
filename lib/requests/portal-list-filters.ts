export function portalRequestFilterParams(query: string, status: string) {
  const params = new URLSearchParams()
  if (query.trim()) params.set("q", query.trim().slice(0, 160))
  if (status && status !== "all") params.set("status", status.slice(0, 80))
  return params
}

export function portalRequestHref(query: string, status: string, id?: string) {
  const path = id ? `/portal/requests/${encodeURIComponent(id)}` : "/portal/requests"
  const params = portalRequestFilterParams(query, status).toString()
  return params ? `${path}?${params}` : path
}

export function matchesPortalRequest(
  request: { trackingNumber?: string; subject?: string; status?: string },
  query: string,
  status: string
) {
  if (status !== "all" && request.status !== status) return false
  const term = query.trim().toLocaleLowerCase()
  return !term || [request.subject, request.trackingNumber].some(value => value?.toLocaleLowerCase().includes(term))
}
