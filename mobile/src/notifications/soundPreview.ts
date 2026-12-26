/**
 * MOB-041 — User-Initiated Notification Sound Preview Player.
 *
 * Plays ONLY the exact approved bundled asset `assets/notifications/Stamp-362622.wav`
 * when the user explicitly taps the "Preview" button in Settings.
 *
 * Guarantees:
 * - Strictly user-initiated (never wired to incoming notification listeners).
 * - Respects iOS silent switch (`playsInSilentModeIOS: false`) — never bypasses silent/DND.
 * - Prevents overlapping playback by unloading any active preview before replaying.
 */

import { Audio } from "expo-av"

// Exact approved unmodified WAV asset from MOB-041 (SHA-256 verified at build & test time)
// eslint-disable-next-line @typescript-eslint/no-require-imports
const APPROVED_STAMP_ASSET = require("../../assets/notifications/Stamp-362622.wav")

let activePreviewSound: Audio.Sound | null = null

export async function stopSoundPreview(): Promise<void> {
  if (!activePreviewSound) return
  const current = activePreviewSound
  activePreviewSound = null
  try {
    await current.stopAsync()
  } catch {
    // Ignore stop errors if already finished
  }
  try {
    await current.unloadAsync()
  } catch {
    // Ignore unload errors if already unloaded
  }
}

export async function playApprovedStampPreview(onComplete?: () => void): Promise<void> {
  await stopSoundPreview()

  await Audio.setAudioModeAsync({
    allowsRecordingIOS: false,
    // Respect hardware Silent switch & Do Not Disturb (MOB-041)
    playsInSilentModeIOS: false,
    staysActiveInBackground: false,
    shouldDuckAndroid: true,
    playThroughEarpieceAndroid: false,
  })

  const { sound } = await Audio.Sound.createAsync(APPROVED_STAMP_ASSET, {
    shouldPlay: true,
    isLooping: false,
    volume: 1.0,
  })
  activePreviewSound = sound

  sound.setOnPlaybackStatusUpdate((status) => {
    if (status.isLoaded && status.didJustFinish) {
      if (activePreviewSound === sound) {
        activePreviewSound = null
      }
      void sound.unloadAsync().catch(() => {})
      onComplete?.()
    }
  })
}
