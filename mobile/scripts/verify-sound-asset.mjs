#!/usr/bin/env node
/**
 * MOB-041 Pre-Build Guardrail:
 * Verifies that the approved NileLink notification sound (`Stamp-362622.wav`)
 * is present, unmodified (exact SHA-256), valid RIFF/WAVE Linear PCM (< 1s),
 * and byte-identical across Expo assets, Android res/raw, and iOS Resources.
 */

import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const APPROVED_SHA256 = "d8838d1409cabab660e834f782db50652f0f0c16acf8852039ccab3467f70330"
const APPROVED_BYTES = 30872
const MAX_DURATION_MS = 1000

const mobileRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

const targets = [
  { label: "Expo asset", relPath: "assets/notifications/Stamp-362622.wav" },
  { label: "Android res/raw", relPath: "android/app/src/main/res/raw/stamp_362622.wav" },
  { label: "iOS bundle resource", relPath: "ios/NileLinkLogistics/Resources/Stamp-362622.wav" },
]

function parseWavInfo(buf) {
  if (buf.length < 44) throw new Error("WAV file too short")
  if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") {
    throw new Error("Invalid RIFF/WAVE header")
  }
  let offset = 12
  let audioFormat = null
  let channels = null
  let sampleRate = null
  let bitsPerSample = null
  let dataBytes = null

  while (offset + 8 <= buf.length) {
    const chunkId = buf.toString("ascii", offset, offset + 4)
    const chunkSize = buf.readUInt32LE(offset + 4)
    const dataStart = offset + 8
    if (chunkId === "fmt " && chunkSize >= 16) {
      audioFormat = buf.readUInt16LE(dataStart)
      channels = buf.readUInt16LE(dataStart + 2)
      sampleRate = buf.readUInt32LE(dataStart + 4)
      bitsPerSample = buf.readUInt16LE(dataStart + 14)
    } else if (chunkId === "data") {
      dataBytes = chunkSize
    }
    offset = dataStart + chunkSize + (chunkSize % 2)
  }

  if (audioFormat !== 1 || !channels || !sampleRate || !bitsPerSample || !dataBytes) {
    throw new Error("WAV must be uncompressed Linear PCM (audioFormat=1)")
  }
  const bytesPerSecond = sampleRate * channels * (bitsPerSample / 8)
  const durationMs = Math.round((dataBytes / bytesPerSecond) * 1000)
  return { audioFormat, channels, sampleRate, bitsPerSample, durationMs }
}

const results = []
for (const target of targets) {
  const fullPath = path.join(mobileRoot, target.relPath)
  const buf = readFileSync(fullPath)
  const sha256 = createHash("sha256").update(buf).digest("hex")
  const wav = parseWavInfo(buf)

  if (buf.length !== APPROVED_BYTES) {
    throw new Error(`${target.label} (${target.relPath}) size mismatch: expected ${APPROVED_BYTES}, got ${buf.length}`)
  }
  if (sha256 !== APPROVED_SHA256) {
    throw new Error(`${target.label} (${target.relPath}) SHA-256 mismatch: expected ${APPROVED_SHA256}, got ${sha256}`)
  }
  if (wav.durationMs <= 0 || wav.durationMs >= MAX_DURATION_MS) {
    throw new Error(`${target.label} duration ${wav.durationMs}ms outside (0, ${MAX_DURATION_MS}ms)`)
  }
  results.push({ label: target.label, relPath: target.relPath, bytes: buf.length, sha256, ...wav })
}

console.log(JSON.stringify({ ok: true, approvedSound: "Stamp-362622.wav", verifiedTargets: results }, null, 2))
