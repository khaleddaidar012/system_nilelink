/**
 * MOB-041 — User-Initiated Notification Sound Preview Player (`expo-audio` SDK 58).
 *
 * Plays ONLY the exact approved bundled asset `assets/notifications/Stamp-362622.wav`
 * when the user explicitly taps the "Preview" button in Settings.
 *
 * Guarantees:
 * - Strictly user-initiated (never wired to incoming notification listeners).
 * - Respects iOS silent switch (`playsInSilentMode: false`) — never bypasses silent/DND.
 * - Prevents overlapping playback by releasing any active preview before replaying.
 */

import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio"

// Exact approved unmodified WAV asset from MOB-041 (SHA-256 verified at build & test time)
// eslint-disable-next-line @typescript-eslint/no-require-imports
const APPROVED_STAMP_ASSET = require("../../assets/notifications/Stamp-362622.wav")

let activePreviewPlayer: AudioPlayer | null = null
let activeSubscription: { remove: () => void } | null = null

export async function stopSoundPreview(): Promise<void> {
  if (activeSubscription) {
    try {
      activeSubscription.remove()
    } catch {
      // Ignore cleanup errors
    }
    activeSubscription = null
  }
  if (!activePreviewPlayer) return
  const current = activePreviewPlayer
  activePreviewPlayer = null
  try {
    current.pause()
  } catch {
    // Ignore pause errors if already finished
  }
  try {
    current.remove()
  } catch {
    // Ignore release errors if already removed
  }
}

export async function playApprovedStampPreview(onComplete?: () => void): Promise<void> {
  await stopSoundPreview()

  await setAudioModeAsync({
    allowsRecording: false,
    // Respect hardware Silent switch & Do Not Disturb (MOB-041)
    playsInSilentMode: false,
    shouldPlayInBackground: false,
    interruptionMode: "duckOthers",
  })

  const player = createAudioPlayer(APPROVED_STAMP_ASSET)
  player.loop = false
  player.volume = 1.0
  activePreviewPlayer = player

  activeSubscription = player.addListener("playbackStatusUpdate", (status) => {
    if (status.didJustFinish) {
      if (activePreviewPlayer === player) {
        void stopSoundPreview()
      }
      onComplete?.()
    }
  })

  player.play()
}
