/**
 * Port of `aws-ivs-meet/src/utils/audio.utils.ts` — drives Meet-style tile visuals via
 * `targetEl.style.setProperty('--tile-audio-level', …)` and the `active-audio` class.
 * Uses an explicit `jobId` (e.g. IVS participant id) instead of `MediaStream.id`.
 */

interface AnalyzerJob {
  targetEl: HTMLElement
  lastAnalyzed?: DOMHighResTimeStamp
  requestAnimationFrameId?: ReturnType<typeof requestAnimationFrame>
  audioActivityDelayTimeoutId?: ReturnType<typeof setTimeout>
  smoothedLevel?: number
}

const AUDIO_ACTIVITY_THRESHOLD = 0.025
const AUDIO_INACTIVITY_DELAY = 1000

const analyzerJobs = new Map<string, AnalyzerJob>()
const audioDisconnects = new Map<string, () => void>()
let globalAudioContext: AudioContext | undefined

function getAudioContext(): AudioContext | null {
  function handleAudioContextStateChange() {
    if (globalAudioContext?.state !== "running") {
      globalAudioContext?.resume().catch(() => {
        /* autoplay / user gesture */
      })
    }
  }

  if (!globalAudioContext) {
    const AC =
      typeof window !== "undefined"
        ? window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        : undefined
    if (!AC) {
      return null
    }
    globalAudioContext = new AC()
    globalAudioContext.addEventListener("statechange", handleAudioContextStateChange)
  }

  return globalAudioContext
}

function createAnalyzer(jobId: string, mediaStream: MediaStream): AnalyserNode | null {
  const audioContext = getAudioContext()
  if (!audioContext) return null
  const analyzer = audioContext.createAnalyser()
  analyzer.fftSize = 1024

  function onMediaStreamSourceEnded() {
    stopMeetTileAnalyzer(jobId)
  }

  const source = audioContext.createMediaStreamSource(mediaStream)
  source.connect(analyzer)
  source.addEventListener("ended", onMediaStreamSourceEnded)

  const disconnect = () => {
    try {
      source.disconnect()
      analyzer.disconnect()
    } catch {
      /* idempotent */
    }
    source.removeEventListener("ended", onMediaStreamSourceEnded)
  }
  audioDisconnects.set(jobId, disconnect)

  return analyzer
}

function startMeetTileAnalyzer({
  jobId,
  targetEl,
  analyzer,
  mediaStream,
  targetRefreshRate
}: {
  jobId: string
  targetEl: HTMLElement
  analyzer: AnalyserNode
  mediaStream: MediaStream
  targetRefreshRate: number
}) {
  const [audioTrack] = mediaStream.getAudioTracks()
  const bufferLength = analyzer.fftSize
  const pcmData = new Float32Array(bufferLength)

  function analyze(timestamp: DOMHighResTimeStamp) {
    const job = analyzerJobs.get(jobId)
    if (!job) return

    let { lastAnalyzed = timestamp, audioActivityDelayTimeoutId } = job
    const delta = timestamp - lastAnalyzed
    const targetRefreshInterval = 1000 / targetRefreshRate

    if (delta > targetRefreshInterval) {
      lastAnalyzed = timestamp - (delta % targetRefreshInterval)

      if (audioTrack.readyState === "ended") {
        stopMeetTileAnalyzer(jobId)
        analyzeMeetTileAudio(jobId, mediaStream, targetEl, targetRefreshRate)
        return
      }

      analyzer.getFloatTimeDomainData(pcmData as never)

      let sumOfSquares = 0
      for (let i = 0; i < bufferLength; i += 1) {
        sumOfSquares += pcmData[i]! ** 2
      }

      const rootMeanSquare = Math.sqrt(sumOfSquares / bufferLength)
      const isActive = rootMeanSquare > AUDIO_ACTIVITY_THRESHOLD

      const rawLevel = Math.min(1, (rootMeanSquare / 0.065) ** 0.5)
      let smoothedLevel = job.smoothedLevel ?? 0
      smoothedLevel = smoothedLevel * 0.58 + rawLevel * 0.42
      if (rootMeanSquare < 0.006) {
        smoothedLevel *= 0.86
      }
      smoothedLevel = Math.max(0, Math.min(1, smoothedLevel))
      targetEl.style.setProperty("--tile-audio-level", smoothedLevel.toFixed(4))

      if (isActive) {
        if (audioActivityDelayTimeoutId !== undefined) {
          clearTimeout(audioActivityDelayTimeoutId)
        }
        audioActivityDelayTimeoutId = undefined
        targetEl.classList.add("active-audio")
      } else if (audioActivityDelayTimeoutId === undefined) {
        audioActivityDelayTimeoutId = setTimeout(() => {
          targetEl.classList.remove("active-audio")
        }, AUDIO_INACTIVITY_DELAY)
      }

      job.smoothedLevel = smoothedLevel
    }

    const requestAnimationFrameId = requestAnimationFrame(analyze)

    analyzerJobs.set(jobId, {
      targetEl,
      lastAnalyzed,
      requestAnimationFrameId,
      audioActivityDelayTimeoutId,
      smoothedLevel: job.smoothedLevel
    })
  }

  requestAnimationFrame(analyze)
}

export function stopMeetTileAnalyzer(jobId: string) {
  const job = analyzerJobs.get(jobId)
  if (!job) return

  const { targetEl, requestAnimationFrameId, audioActivityDelayTimeoutId } = job
  if (requestAnimationFrameId) {
    cancelAnimationFrame(requestAnimationFrameId)
  }
  if (audioActivityDelayTimeoutId !== undefined) {
    clearTimeout(audioActivityDelayTimeoutId)
  }

  audioDisconnects.get(jobId)?.()
  audioDisconnects.delete(jobId)

  targetEl.classList.remove("active-audio")
  targetEl.style.setProperty("--tile-audio-level", "0")
  analyzerJobs.delete(jobId)
}

/**
 * Start RMS analysis for `mediaStream` and write levels / `active-audio` on `targetEl`.
 * Returns a disposer; call when stream or tile unmounts.
 */
export function analyzeMeetTileAudio(
  jobId: string,
  mediaStream: MediaStream,
  targetEl: HTMLElement,
  targetRefreshRate = 30
): () => void {
  if (typeof window === "undefined") return () => {}

  const [audioTrack] = mediaStream.getAudioTracks()

  if (!audioTrack || analyzerJobs.has(jobId)) {
    if (!audioTrack) {
      // eslint-disable-next-line no-console -- parity with aws debug
      console.warn("analyzeMeetTileAudio: no audio track", {
        jobId,
        tracks: mediaStream.getTracks().map((t) => ({ kind: t.kind, id: t.id, readyState: t.readyState }))
      })
    }
    return () => {}
  }

  const analyzer = createAnalyzer(jobId, mediaStream)
  if (!analyzer) {
    return () => {}
  }

  analyzerJobs.set(jobId, { targetEl })

  startMeetTileAnalyzer({
    jobId,
    targetEl,
    analyzer,
    mediaStream,
    targetRefreshRate
  })

  return () => stopMeetTileAnalyzer(jobId)
}
