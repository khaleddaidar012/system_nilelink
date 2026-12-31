/**
 * MOB-054 — Professional NileLink Email Signature & Employee Personal Details Tests.
 */

import test from "node:test"
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

import {
  COMPANY_LANDLINE_NUMBER,
  COMPANY_WHATSAPP_NUMBER,
  getEmployeeWhatsAppDisclosure,
  getNileLinkMailboxSignature,
  isEmployeeWhatsAppMobile,
  validateMailboxPersonalDetails,
} from "../src/staff/mailboxSignatureCore.ts"
import { NileLinkHttpClient } from "../src/services/apiClientCore.ts"
import { MOBILE_API_CONTRACT_CATALOG } from "../src/services/apiContract.ts"

const mobileRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

test("MOB-054 AC #1: company signature uses English Light template with company-domain WhatsApp link (no exposed number) and icons without text labels", () => {
  const sig = getNileLinkMailboxSignature({ preview: false })

  // Always English Light template (`#ffffff` background, `#161616` text, lang="en" dir="ltr")
  assert.match(sig.html, /data-nilelink-signature="v1"/)
  assert.match(sig.html, /lang="en" dir="ltr"/)
  assert.match(sig.html, /background-color:#ffffff;color:#161616/)
  assert.match(sig.html, /https:\/\/nilelinklogistics\.com\/brand\/nilelink\/logos\/print-lockup-en\.png/)

  // WhatsApp is a company-domain link with NO visible raw WhatsApp phone number!
  const waRow = sig.contacts.find((c) => c.icon === "whatsapp")
  assert.ok(waRow)
  assert.equal(waRow.label, "WhatsApp")
  assert.equal(waRow.url, "https://nilelinklogistics.com/api/mail-chat")
  assert.doesNotMatch(sig.html, /0100\s*001\s*8549|201000018549|wa\.me/)
  assert.doesNotMatch(sig.text, /0100\s*001\s*8549|201000018549|wa\.me/)

  // Icons for WhatsApp, landline phone, email, website — NO "Email:" / "Website:" / "Landline:" labels & NO duplicates
  assert.deepEqual(
    sig.contacts.map((c) => c.icon),
    ["whatsapp", "phone", "email", "website"],
  )
  assert.equal(sig.contacts[1].label, COMPANY_LANDLINE_NUMBER)
  assert.equal(sig.contacts[2].label, "info@nilelinklogistics.com")
  assert.equal(sig.contacts[3].label, "nilelinklogistics.com")
  assert.doesNotMatch(sig.html, /Email:|Website:|Landline:|WhatsApp:/i)
  assert.match(sig.html, /signature-whatsapp\.png/)
  assert.match(sig.html, /signature-phone\.png/)
  assert.match(sig.html, /signature-email\.png/)
  assert.match(sig.html, /signature-website\.png/)
  assert.equal(sig.hidesCompanyNumbers, false)
})

test("MOB-054 AC #2: enabling employee personal details shows name & job title, uses company-domain WhatsApp link without number, and HIDES BOTH company numbers", () => {
  const employee = {
    name: "Ahmed Tarek",
    title: "Freight & Customs Operations Lead",
    phone: "01012345678",
    email: "operations@nilelinklogistics.com",
    chatQuery: "?staff=usr_42&key=signed_hmac_123",
  }

  const sig = getNileLinkMailboxSignature({ preview: false, employee })
  assert.equal(sig.hidesCompanyNumbers, true)
  assert.equal(sig.usesEmployeeIdentity, true)

  // Shows employee name, job title, and English light logo on #ffffff
  assert.match(sig.html, /Ahmed Tarek/)
  assert.match(sig.html, /Freight &amp; Customs Operations Lead/)
  assert.match(sig.html, /NileLink Logistics/)
  assert.match(sig.html, /background-color:#ffffff/)

  // STRICTLY HIDES BOTH company numbers (+20 100 001 8549 & +2 057 2222008)
  assert.doesNotMatch(sig.html, /057\s*2222008|20572222008|0100\s*001\s*8549|201000018549/)
  assert.doesNotMatch(sig.text, /057\s*2222008|20572222008|0100\s*001\s*8549|201000018549/)
  assert.ok(COMPANY_WHATSAPP_NUMBER && COMPANY_LANDLINE_NUMBER)

  // Employee WhatsApp uses company-domain /api/mail-chat link WITHOUT displaying raw mobile number!
  assert.deepEqual(
    sig.contacts.map((c) => c.icon),
    ["whatsapp", "email", "website"],
  )
  assert.equal(sig.contacts[0].label, "WhatsApp")
  assert.equal(
    sig.contacts[0].url,
    "https://nilelinklogistics.com/api/mail-chat?staff=usr_42&key=signed_hmac_123",
  )
  assert.doesNotMatch(sig.html, /01012345678/)
  assert.doesNotMatch(sig.text, /01012345678/)
  assert.equal(sig.contacts[1].label, "operations@nilelinklogistics.com")
  assert.equal(sig.contacts[2].label, "nilelinklogistics.com")
  assert.doesNotMatch(sig.html, /Email:|Website:|Landline:|WhatsApp:/i)

  // Non-WhatsApp office phone renders tel: row while STILL hiding both company numbers
  assert.equal(isEmployeeWhatsAppMobile("01012345678"), true)
  assert.equal(isEmployeeWhatsAppMobile("+20 101 234 5678"), true)
  assert.equal(isEmployeeWhatsAppMobile("057 222 1111"), false)
  const landlineEmpSig = getNileLinkMailboxSignature({
    preview: true,
    employee: { ...employee, phone: "057 222 1111", chatQuery: "" },
  })
  assert.deepEqual(
    landlineEmpSig.contacts.map((c) => c.icon),
    ["phone", "email", "website"],
  )
  assert.equal(landlineEmpSig.contacts[0].label, "057 222 1111")
  assert.doesNotMatch(landlineEmpSig.html, /057\s*2222008/)

  // Empty phone omits WhatsApp & phone rows while still hiding company numbers
  const noPhoneSig = getNileLinkMailboxSignature({
    preview: true,
    employee: { ...employee, phone: "", chatQuery: "" },
  })
  assert.deepEqual(
    noPhoneSig.contacts.map((c) => c.icon),
    ["email", "website"],
  )
})

test("MOB-054 AC #3: validates personal details, discloses WhatsApp number visibility honestly, and calls POST /api/admin/mailbox { action: personal }", async () => {
  assert.deepEqual(
    validateMailboxPersonalDetails({ name: "  Ahmed Tarek ", title: " Ops Lead ", phone: "+20 101 234 5678" }),
    { valid: true, normalized: { name: "Ahmed Tarek", title: "Ops Lead", phone: "+20 101 234 5678" } },
  )
  assert.equal(validateMailboxPersonalDetails({ name: "   ", title: "Ops", phone: "" }).valid, false)
  assert.equal(validateMailboxPersonalDetails({ name: "Ahmed", title: "Ops", phone: "abc123" }).valid, false)
  assert.equal(validateMailboxPersonalDetails({ name: "Ahmed\nInjected", title: "", phone: "" }).valid, false)

  // Mandatory honest disclosure: phone number may appear after opening WhatsApp
  assert.match(getEmployeeWhatsAppDisclosure("ar"), /بعد فتح واتساب/)
  assert.match(getEmployeeWhatsAppDisclosure("en"), /after opening WhatsApp/i)

  const calls = []
  const client = new NileLinkHttpClient({
    baseUrl: "https://nilelinklogistics.com",
    isNativeClient: true,
    fetchImpl: async (url, init) => {
      calls.push({
        url: String(url),
        method: init?.method,
        headers: init?.headers ?? {},
        body: JSON.parse(String(init?.body || "{}")),
      })
      return new Response(
        JSON.stringify({
          personal: {
            name: "Ahmed Tarek",
            title: "Ops Lead",
            phone: "01012345678",
            email: "operations@nilelinklogistics.com",
            chatQuery: "?staff=usr_1&key=tok",
          },
        }),
        { status: 200 },
      )
    },
  })

  const res = await client.saveMailboxPersonalDetails({
    name: "Ahmed Tarek",
    title: "Ops Lead",
    phone: "01012345678",
  })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].method, "POST")
  assert.equal(calls[0].url, "https://nilelinklogistics.com/api/admin/mailbox")
  assert.equal(calls[0].headers.origin, "https://nilelinklogistics.com")
  assert.deepEqual(calls[0].body, {
    action: "personal",
    details: { name: "Ahmed Tarek", title: "Ops Lead", phone: "01012345678" },
  })
  assert.equal(res.personal?.chatQuery, "?staff=usr_1&key=tok")
  assert.ok(MOBILE_API_CONTRACT_CATALOG.find((op) => op.id === "admin.mailbox.personal"))

  const modalSrc = await readFile(
    path.join(mobileRoot, "src/components/staff/MailboxPersonalDetailsModal.tsx"),
    "utf8",
  )
  assert.match(modalSrc, /بياناتي/)
  assert.match(modalSrc, /تعديل/)
  assert.match(modalSrc, /getEmployeeWhatsAppDisclosure/)
})
