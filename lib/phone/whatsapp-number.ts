const digitReplacements = Array.from({ length: 10 }, (_, digit) => [
  [String.fromCharCode(0x660 + digit), String(digit)],
  [String.fromCharCode(0x6f0 + digit), String(digit)],
]).flat()

const separators = [" ", "-", "(", ")", ".", "+"]

export function normalizeWhatsAppNumber(value: string): string | null {
  const phone = value.trim().replace(/[\u0660-\u0669\u06f0-\u06f9]/g, digit =>
    String(digit.charCodeAt(0) & 0xf),
  )
  if (!/^\+?[0-9 ().-]+$/.test(phone)) return null

  let digits = phone.replace(/[^0-9]/g, "")
  if (!phone.startsWith("+") && digits.startsWith("00")) digits = digits.slice(2)
  else if (!phone.startsWith("+") && /^01[0125]\d{8}$/.test(digits)) digits = `20${digits.slice(1)}`

  // Deduplicate trunk leading `0` after common MENA country codes (e.g. `+20 010...` -> `2010...`)
  if (/^2001[0125]\d{8}$/.test(digits)) digits = `20${digits.slice(3)}`
  else if (/^96605\d{8}$/.test(digits)) digits = `966${digits.slice(4)}`
  else if (/^97105\d{8}$/.test(digits)) digits = `971${digits.slice(4)}`

  return /^[1-9]\d{7,14}$/.test(digits) ? digits : null
}

export function whatsappNumberLookup(digits: string) {
  return [digits, `00${digits}`, /^201[0125]\d{8}$/.test(digits) ? `0${digits.slice(2)}` : digits]
}

export function storedPhoneDigitsSql(jsonExpression = "json_extract(data, '$.phone')"): string {
  return [
    ...digitReplacements,
    ...separators.map(character => [character, ""]),
  ].reduce((sql, [from, to]) => `replace(${sql}, '${from}', '${to}')`, `trim(coalesce(${jsonExpression}, ''))`)
}

export const storedWhatsAppDigitsSql = storedPhoneDigitsSql("json_extract(data, '$.phone')")
