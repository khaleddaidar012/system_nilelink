const cairoInvoiceDate = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Cairo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
})

export function formatInvoiceDate(value?: Date | string | null): string {
  const input = typeof value === "string" ? value.trim() : value
  if (!input) return "—"

  if (typeof input === "string") {
    const isoDay = input.match(/^(\d{4})-(\d{2})-(\d{2})(?=$|T)/)
    if (isoDay) {
      const [date, year, month, day] = isoDay
      const calendarDate = new Date(`${date}T00:00:00Z`)
      if (!Number.isFinite(calendarDate.getTime()) || calendarDate.toISOString().slice(0, 10) !== date) return "—"
      const displayedDay = `${day}/${month}/${year}`
      if (input === date) return displayedDay

      // A timestamp with no offset already names the intended local calendar day.
      if (/^T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?$/.test(input.slice(date.length))) return displayedDay
    }
  }

  const date = input instanceof Date ? input : new Date(input)
  return Number.isFinite(date.getTime()) ? cairoInvoiceDate.format(date) : "—"
}
