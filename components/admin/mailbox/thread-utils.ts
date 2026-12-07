import type { MailFolder, MailMessage, MailSummary } from "./types"

export interface IndexedMailSummary extends MailSummary {
  folder: string
  uidValidity: string
  outgoing: boolean
}

export interface ThreadMessage extends MailMessage {
  folder: string
  uidValidity: string
  outgoing: boolean
}

export interface MailThread {
  key: string
  subject: string
  counterpart: string
  counterpartEmail: string
  latestDate: string | null
  unreadCount: number
  messages: IndexedMailSummary[]
}

export function normalizeSubject(subject: string): string {
  return (subject || "")
    .replace(/^(\s*(re|fwd|fw|aw|sv|رد|إعادة\s*توجيه)\s*[:：]\s*)+/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
}

export function isSentFolder(folder: Pick<MailFolder, "path" | "name" | "specialUse">): boolean {
  const path = folder.path.trim().toLowerCase()
  const name = folder.name.trim().toLowerCase()
  const special = (folder.specialUse || "").trim().toLowerCase()
  const combined = `${path} ${name} ${special}`
  return special.includes("\\sent") || /sent items/.test(combined) || /(^|[\\/ ])sent([\\/ ]|$)/.test(combined)
}

export function isOutgoingAddress(msg: Pick<MailSummary, "from">, ownEmail: string | null | undefined, folderIsSent: boolean): boolean {
  if (folderIsSent) return true
  const me = (ownEmail || "").trim().toLowerCase()
  if (!me) return false
  return msg.from.some((a) => (a.address || "").trim().toLowerCase() === me)
}

function counterpartOf(msg: MailSummary, ownEmail: string | null | undefined, outgoing: boolean): { label: string; email: string } {
  const me = (ownEmail || "").trim().toLowerCase()
  const list = outgoing ? msg.to : msg.from
  const primary = list.find((a) => (a.address || "").trim().toLowerCase() !== me) || list[0] || msg.from[0] || msg.to[0]
  const email = (primary?.address || "").trim().toLowerCase()
  const label = (primary?.name || "").trim() || email || "Unknown"
  return { label, email }
}

export function buildThreads(items: IndexedMailSummary[], ownEmail: string | null | undefined): MailThread[] {
  const seenKey = new Set<string>()
  const unique: IndexedMailSummary[] = []
  for (const item of items) {
    const dedupKey = `${item.folder}:${item.uid}`
    if (seenKey.has(dedupKey)) continue
    seenKey.add(dedupKey)
    unique.push(item)
  }

  const groups = new Map<string, IndexedMailSummary[]>()
  for (const item of unique) {
    const normSubj = normalizeSubject(item.subject)
    const cp = counterpartOf(item, ownEmail, item.outgoing)
    const groupKey = normSubj
      ? `subj:${normSubj}::${cp.email || "any"}`
      : `uid:${item.folder}:${item.uid}`
    const arr = groups.get(groupKey)
    if (arr) arr.push(item)
    else groups.set(groupKey, [item])
  }

  const threads: MailThread[] = []
  for (const [key, list] of groups.entries()) {
    list.sort((a, b) => {
      const ta = a.date ? Date.parse(a.date) : 0
      const tb = b.date ? Date.parse(b.date) : 0
      return ta - tb
    })
    const latest = list[list.length - 1]
    const firstNonEmptySubject = list.find((m) => (m.subject || "").trim())?.subject || latest.subject || ""
    const incomingLatest = [...list].reverse().find((m) => !m.outgoing) || latest
    const cp = counterpartOf(incomingLatest, ownEmail, incomingLatest.outgoing)
    threads.push({
      key,
      subject: firstNonEmptySubject.replace(/^(\s*(re|fwd|fw)\s*[:：]\s*)+/i, "").trim() || firstNonEmptySubject,
      counterpart: cp.label,
      counterpartEmail: cp.email,
      latestDate: latest.date,
      unreadCount: list.filter((m) => !m.seen && !m.outgoing).length,
      messages: list,
    })
  }

  threads.sort((a, b) => {
    const ta = a.latestDate ? Date.parse(a.latestDate) : 0
    const tb = b.latestDate ? Date.parse(b.latestDate) : 0
    return tb - ta
  })
  return threads
}

export function stripQuotedReply(text: string): { main: string; quoted: string } {
  const normalized = (text || "").replace(/\r\n/g, "\n").trim()
  if (!normalized) return { main: "", quoted: "" }
  const patterns = [
    /\nOn\s.+wrote:\s*\n/i,
    /\nفي\s.+كتب.+\n/i,
    /\n-{2,}\s*Original Message\s*-{2,}\n/i,
    /\nFrom:\s.+\n(?:Sent|Date):\s/i,
    /\nمن:\s.+\n(?:التاريخ|تاريخ):\s/i,
  ]
  let cutIndex = -1
  for (const regex of patterns) {
    const match = regex.exec(normalized)
    if (match && (cutIndex === -1 || match.index < cutIndex)) {
      cutIndex = match.index
    }
  }
  if (cutIndex > 0) {
    return {
      main: normalized.slice(0, cutIndex).trim(),
      quoted: normalized.slice(cutIndex).trim(),
    }
  }
  return { main: normalized, quoted: "" }
}
