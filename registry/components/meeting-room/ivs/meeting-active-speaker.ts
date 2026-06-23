/**
 * Picks a dominant speaker from participant mic streams (Meet / Zoom-style speaker view).
 * Uses the same RMS threshold as tile audio analysis; adds hold time to reduce flicker.
 */

const AUDIO_ACTIVITY_THRESHOLD = 0.025
const SWITCH_MARGIN = 1.25
const MIN_HOLD_MS = 900
const INACTIVITY_FALLBACK_MS = 1600

export type ActiveSpeakerInput = {
  id: string
  stream: MediaStream | null | undefined
  isAudioMuted: boolean
  isHost?: boolean
}

let sharedAudioContext: AudioContext | undefined

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null

  if (!sharedAudioContext) {
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AC) return null
    sharedAudioContext = new AC()
    sharedAudioContext.addEventListener("statechange", () => {
      const ctx = sharedAudioContext
      if (ctx && ctx.state !== "running") {
        void ctx.resume().catch(() => {
          /* autoplay policies */
        })
      }
    })
  }

  return sharedAudioContext
}

type AnalyzerEntry = {
  analyzer: AnalyserNode
  pcmData: Float32Array
  disconnect: () => void
}

function defaultFeaturedId(participants: ActiveSpeakerInput[]): string | null {
  const host = participants.find((p) => p.isHost)
  if (host) return host.id
  return participants[0]?.id ?? null
}

/**
 * Tracks mic activity and calls `onChange` when the featured speaker should change.
 * Only participants with an unmuted audio track are considered.
 */
export function trackActiveSpeaker(
  participants: ActiveSpeakerInput[],
  onChange: (speakerId: string | null) => void,
): () => void {
  if (typeof window === "undefined") return () => {}

  const eligible = participants.filter(
    (p) => !p.isAudioMuted && p.stream && p.stream.getAudioTracks().some((t) => t.readyState === "live"),
  )

  if (eligible.length === 0) {
    onChange(null)
    return () => {}
  }

  // One unmuted speaker — feature them without needing a "contest" between two mics.
  if (eligible.length === 1) {
    onChange(eligible[0]!.id)
    return () => {}
  }

  const audioContext = getAudioContext()
  if (!audioContext) {
    onChange(defaultFeaturedId(eligible))
    return () => {}
  }

  const analyzers = new Map<string, AnalyzerEntry>()
  let currentId: string | null = defaultFeaturedId(eligible)
  let lastSwitchAt = Date.now()
  let lastActiveAt = Date.now()
  let rafId = 0

  onChange(currentId)

  for (const participant of eligible) {
    const stream = participant.stream!
    const [audioTrack] = stream.getAudioTracks()
    if (!audioTrack) continue

    const analyzer = audioContext.createAnalyser()
    analyzer.fftSize = 1024
    const source = audioContext.createMediaStreamSource(stream)
    source.connect(analyzer)

    const disconnect = () => {
      try {
        source.disconnect()
        analyzer.disconnect()
      } catch {
        /* idempotent */
      }
    }

    analyzers.set(participant.id, {
      analyzer,
      pcmData: new Float32Array(analyzer.fftSize),
      disconnect,
    })
  }

  const measure = () => {
    const levels = new Map<string, number>()

    for (const [id, entry] of analyzers) {
      entry.analyzer.getFloatTimeDomainData(entry.pcmData as never)
      let sumOfSquares = 0
      for (let i = 0; i < entry.pcmData.length; i += 1) {
        sumOfSquares += entry.pcmData[i]! ** 2
      }
      levels.set(id, Math.sqrt(sumOfSquares / entry.pcmData.length))
    }

    let loudestId: string | null = null
    let loudestLevel = 0
    for (const [id, level] of levels) {
      if (level > loudestLevel) {
        loudestLevel = level
        loudestId = id
      }
    }

    const now = Date.now()
    const currentLevel = currentId ? (levels.get(currentId) ?? 0) : 0
    const currentIsActive = currentLevel > AUDIO_ACTIVITY_THRESHOLD

    if (loudestId && loudestLevel > AUDIO_ACTIVITY_THRESHOLD) {
      lastActiveAt = now
      const shouldSwitch =
        loudestId !== currentId &&
        now - lastSwitchAt >= MIN_HOLD_MS &&
        (loudestLevel >= currentLevel * SWITCH_MARGIN || !currentIsActive)

      if (shouldSwitch) {
        currentId = loudestId
        lastSwitchAt = now
        onChange(currentId)
      }
    } else if (!currentIsActive && now - lastActiveAt >= INACTIVITY_FALLBACK_MS) {
      const fallbackId = defaultFeaturedId(eligible)
      if (fallbackId && fallbackId !== currentId) {
        currentId = fallbackId
        lastSwitchAt = now
        onChange(currentId)
      }
    }

    rafId = requestAnimationFrame(measure)
  }

  rafId = requestAnimationFrame(measure)

  return () => {
    cancelAnimationFrame(rafId)
    for (const entry of analyzers.values()) {
      entry.disconnect()
    }
    analyzers.clear()
  }
}
