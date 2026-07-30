"use client"

/**
 * Amazon IVS Real-Time + Masai meeting shell in one place.
 *
 * Stream / mute handling mirrors `aws-ivs-meet` `useStreams` + `useStage`:
 * keep `StageStream[]` per participant, derive mic/camera UI from `stream.isMuted`,
 * build composite `MediaStream` from `stream.mediaStreamTrack`, and mute local
 * publish with `LocalStageStream.setMuted()` for **audio** (not only `MediaStreamTrack.enabled`).
 * **Video** is toggled by `MediaStreamTrack.stop()` when off and `getUserMedia` again when on.
 *
 * Tile speaking visuals follow `aws-ivs-meet`: `meeting-tile-analyze-audio` + CSS
 * (`--tile-audio-level`, `.active-audio` on `.active-audio-base`), not React RMS state.
 */

import {
  LocalStageStream,
  Stage,
  StageEvents,
  StageParticipantPublishState,
  StreamType,
  type StageParticipantInfo,
  type StageStream
} from "amazon-ivs-web-broadcast"
import { Maximize, Minimize } from "lucide-react"
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
  type SyntheticEvent
} from "react"

import { cn } from "@/lib/utils"

import { MeetingControlsBar } from "../meeting-controls-bar"
import { MeetingParticipantTile } from "../meeting-participant-tile"
import { MeetingRoom } from "../meeting-room"
import { MeetingVideoGrid } from "../meeting-video-grid"
import {
  resolveMeetingPermissions,
  type MeetingFooterAction,
  type MeetingParticipantTileView,
  type MeetingPermissions,
  type MeetingRecording,
  type MeetingRole,
  type MeetingTileMessage
} from "../types"

import {
  CAMERA_VIDEO_CONSTRAINTS,
  SCREEN_AUDIO_CONSTRAINTS,
  SCREEN_VIDEO_CONSTRAINTS
} from "./media-quality"
import { trackActiveSpeaker } from "./meeting-active-speaker"
import { MinimalDisplayStageStrategy } from "./minimal-display-stage-strategy"
import { MinimalUserStageStrategy } from "./minimal-user-stage-strategy"

const {
  STAGE_PARTICIPANT_JOINED,
  STAGE_PARTICIPANT_LEFT,
  STAGE_PARTICIPANT_STREAMS_ADDED,
  STAGE_PARTICIPANT_STREAMS_REMOVED,
  STAGE_PARTICIPANT_PUBLISH_STATE_CHANGED,
  STAGE_PARTICIPANT_METADATA_CHANGED,
  STAGE_STREAM_MUTE_CHANGED,
  ERROR: STAGE_ERROR
} = StageEvents

/** After `stage.join()`, wait briefly for already-connected remotes before choosing UI. */
const STAGE_SETTLE_MS = 800

/**
 * IVS join credentials and identity. Minted by your backend
 * (`CreateParticipantToken` / display token for screen share).
 */
export type IvsMeetingSession = {
  /** Participant JWT from your backend (`CreateParticipantToken`). */
  token: string
  /**
   * Display-group JWT for screen sharing (same stage ARN, typically `userId-display`).
   * When set, the toolbar shows a screen-share control; sharing opens a second
   * publish-only stage connection so the screen appears as its own tile.
   */
  displayToken?: string
  /** Stable id for your app (e.g. correlates with `MeetingRoom` local participant). */
  participantId: string
  /** Name shown on the local tile and sent as a stage attribute. */
  displayName: string
  /** Meeting / stage id used by the shell and host-app correlation. */
  meetingId: string
}

/**
 * Who can publish what. `role` sets defaults; `permissions` overrides any single flag
 * (e.g. promote a `user` to mic/camera/screen without making them a layout `host`).
 */
export type IvsMeetingCapabilities = {
  /**
   * Coarse role used to derive capabilities. Defaults to `"user"` (subscribe-only).
   * `"host"` can publish camera/mic, share screen, and record (unless overridden).
   */
  role?: MeetingRole
  /**
   * Per-capability overrides on top of the role defaults — e.g.
   * `{ canPublishMic: true, canPublishCamera: true, canShareScreen: true }`.
   */
  permissions?: Partial<MeetingPermissions>
}

/**
 * Local publish / tile behaviour that is not permission-related.
 */
export type IvsMeetingMediaOptions = {
  /**
   * Hide the local participant tile (e.g. listen-only students).
   * @default false
   */
  hideLocalParticipant?: boolean
  /**
   * When true, acquire camera/mic and publish immediately after joining.
   * Set false so users opt in via the toolbar (typical for classrooms).
   * @default true
   */
  autoPublishOnJoin?: boolean
  /**
   * Mirror the local camera preview horizontally (CSS only; does not change publish).
   * @default true
   */
  mirrorLocalVideo?: boolean
  /**
   * Mirror remote camera tiles on this client only (CSS; skip screen share).
   * @default true
   */
  mirrorRemoteVideo?: boolean
}

/**
 * Host-app styling for the IVS shell. All fields optional; omit to use block defaults.
 */
export type IvsMeetingLiveAppearance = {
  /** Stage / room shell background (CSS color, e.g. `#000`, `black`, `rgb(0 0 0)`). */
  backgroundColor?: string
  /** Extra Tailwind/classes on the inner `MeetingRoom` shell. */
  roomClassName?: string
  /** Extra classes on participant `<video>` elements. */
  videoClassName?: string
  /** Extra classes on the stage / grid container. */
  stageClassName?: string
  /**
   * Host CTA color (hex) for Meet-style speaking rings / tile audio halo
   * (`--tile-audio-color`). Falls back to `#22c55e` when omitted.
   */
  ctaColor?: string
  /** Footer / controls bar — merged over block defaults (tw-merge friendly). */
  footerClassName?: string
  /** Footer toolbar background (CSS color). */
  footerBackgroundColor?: string
  /** Extra inline styles on the footer toolbar. */
  footerStyle?: CSSProperties
  /** Extra classes on each footer icon button (mic, camera, leave, …). */
  footerButtonClassName?: string
}

/**
 * Props for {@link IvsMeetingLive}, grouped by concern:
 *
 * | Group | Purpose |
 * |-------|---------|
 * | `session` | Tokens + identity (required) |
 * | `capabilities` | Role / publish matrix |
 * | `media` | Auto-publish, hide local tile |
 * | `appearance` | Colors / classNames |
 * | `footerActions` | App-owned toolbar buttons (participants, chat, …) |
 * | `recording` | Host composition toggle (app owns AWS calls) |
 *
 * Product features (roster, chat, polls) stay in the host app — pass icons via
 * `footerActions` and render panels beside this block. See `README.md` in this folder.
 */
export type IvsMeetingLiveProps = {
  /** IVS tokens and participant identity. */
  session: IvsMeetingSession
  /** Publish / subscribe capabilities. Defaults to subscribe-only `user`. */
  capabilities?: IvsMeetingCapabilities
  /** Local media join behaviour. */
  media?: IvsMeetingMediaOptions
  /** Visual theming for stage, tiles, and footer. */
  appearance?: IvsMeetingLiveAppearance
  /**
   * Extra footer buttons owned by the host app (participants, chat, raise hand…).
   * The block renders them and fires `onClick`; the app owns any panel/modal.
   */
  footerActions?: MeetingFooterAction[]
  /**
   * IVS stage composition (recording). Shown when provided and `canRecord` is true.
   * Your backend should call AWS `StartComposition` / `StopComposition` in `onToggle`.
   */
  recording?: MeetingRecording
  /** Called when the user leaves (after local teardown). */
  onLeave: () => void
  /**
   * Classes on the **root** wrapper (fills parent: use `h-full min-h-0`, `flex-1`, etc.).
   * The inner `MeetingRoom` always stretches (`min-h-0 flex-1`) within this root.
   */
  className?: string
}

const DEFAULT_IVS_MEETING_CTA = "#22c55e"

const MEDIA_PERMISSION_HINT =
  "Allow access in your browser settings, then use the controls below to try again."

function mediaPermissionTitle(camera: boolean, microphone: boolean): string {
  if (camera && microphone) return "Camera & microphone blocked"
  if (camera) return "Camera access denied"
  if (microphone) return "Microphone access denied"
  return "Media access denied"
}

function tileMessageFromMediaError(
  error: unknown,
  context: { camera: boolean; microphone: boolean }
): MeetingTileMessage | null {
  if (error instanceof DOMException) {
    switch (error.name) {
      case "NotAllowedError":
      case "PermissionDeniedError":
        return {
          variant: "permission",
          text: mediaPermissionTitle(context.camera, context.microphone),
          hint: MEDIA_PERMISSION_HINT
        }
      case "NotFoundError":
      case "DevicesNotFoundError":
        return {
          variant: "error",
          text:
            context.camera && context.microphone
              ? "No camera or microphone found"
              : context.camera
                ? "No camera found"
                : "No microphone found",
          hint: "Connect a device and try again."
        }
      case "NotReadableError":
      case "TrackStartError":
        return {
          variant: "error",
          text: "Device is already in use",
          hint: "Close other apps using your camera or microphone."
        }
      default:
        break
    }
  }

  const msg = error instanceof Error ? error.message : String(error)
  if (/permission/i.test(msg)) {
    return {
      variant: "permission",
      text: mediaPermissionTitle(context.camera, context.microphone),
      hint: MEDIA_PERMISSION_HINT
    }
  }

  return null
}

function isMediaPermissionMessage(message: string): boolean {
  return /permission/i.test(message) || /not allowed/i.test(message)
}

function applyLocalMediaFailure(
  error: unknown,
  context: { camera: boolean; microphone: boolean }
): MeetingTileMessage | null {
  const tileMsg = tileMessageFromMediaError(error, context)
  if (tileMsg) return tileMsg

  const msg = error instanceof Error ? error.message : String(error)
  if (isMediaPermissionMessage(msg)) {
    return {
      variant: "permission",
      text: mediaPermissionTitle(context.camera, context.microphone),
      hint: MEDIA_PERMISSION_HINT
    }
  }

  return null
}

const PLAYBACK_MESSAGE_DELAY_MS = 1500

function playbackMessageFor(
  el: HTMLVideoElement,
  streams: StageStream[] | undefined,
  isLocal: boolean
): MeetingTileMessage | null {
  // Local preview briefly lacks decoded frames while the camera warms up — never flash errors.
  if (isLocal) return null

  const videoStageStream = streams?.find((s) => s.streamType === StreamType.VIDEO)
  // Camera intentionally off (no video publish, muted, or publisher stopped the track).
  if (!videoStageStream || videoStageStream.isMuted) {
    return null
  }
  if (videoStageStream.mediaStreamTrack?.readyState === "ended") {
    return null
  }

  const mediaStream = el.srcObject instanceof MediaStream ? el.srcObject : null
  const hasLiveVideoTrack = Boolean(
    mediaStream?.getVideoTracks().some((t) => t.readyState === "live") ||
      videoStageStream.mediaStreamTrack?.readyState === "live"
  )

  if (!hasLiveVideoTrack) {
    return {
      variant: "playback",
      text: "Connecting video…",
      hint: "Waiting for video stream."
    }
  }

  if (el.paused || el.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
    return {
      variant: "playback",
      text: "Video not playing",
      hint: "Click anywhere on the meeting to start video."
    }
  }

  return null
}

function attachVideoPlaybackMonitor(
  el: HTMLVideoElement,
  participantId: string,
  isLocal: boolean,
  streamsRef: MutableRefObject<StreamsByParticipantId>,
  setPlaybackTileMessages: Dispatch<SetStateAction<Record<string, MeetingTileMessage>>>
) {
  if (isLocal) return () => {}

  let showTimer: number | null = null

  const clearPlaybackMessage = () => {
    if (showTimer) {
      window.clearTimeout(showTimer)
      showTimer = null
    }
    setPlaybackTileMessages((prev) => {
      if (!(participantId in prev)) return prev
      const { [participantId]: _, ...rest } = prev
      return rest
    })
  }

  const commitMessage = (message: MeetingTileMessage) => {
    setPlaybackTileMessages((prev) => {
      const current = prev[participantId]
      if (
        current?.text === message.text &&
        current?.hint === message.hint &&
        current?.variant === message.variant
      ) {
        return prev
      }
      return { ...prev, [participantId]: message }
    })
  }

  const evaluate = () => {
    const streams = streamsRef.current[participantId]
    const message = playbackMessageFor(el, streams, isLocal)

    if (!message) {
      clearPlaybackMessage()
      return
    }

    if (showTimer) window.clearTimeout(showTimer)
    showTimer = window.setTimeout(() => {
      showTimer = null
      const latest = playbackMessageFor(el, streamsRef.current[participantId], isLocal)
      if (latest) commitMessage(latest)
    }, PLAYBACK_MESSAGE_DELAY_MS)
  }

  const events = [
    "loadeddata",
    "loadedmetadata",
    "playing",
    "pause",
    "emptied",
    "stalled",
    "waiting",
    "canplay"
  ] as const

  for (const event of events) {
    el.addEventListener(event, evaluate)
  }

  const delayed = window.setTimeout(evaluate, PLAYBACK_MESSAGE_DELAY_MS)
  const interval = window.setInterval(evaluate, 3000)

  return () => {
    for (const event of events) {
      el.removeEventListener(event, evaluate)
    }
    window.clearTimeout(delayed)
    window.clearInterval(interval)
    if (showTimer) window.clearTimeout(showTimer)
  }
}

type StreamsByParticipantId = Record<string, StageStream[]>

function isScreenShareParticipant(p: StageParticipantInfo): boolean {
  return (
    p.attributes?.participantGroup === "display" ||
    p.attributes?.mediaType === "screen"
  )
}

function isHostStageParticipant(p: StageParticipantInfo): boolean {
  const role = p.attributes?.role
  if (role === "host") return true
  const isHost = p.attributes?.isHost
  return isHost === "true" || isHost === true
}

function tileFromParticipant(p: StageParticipantInfo): MeetingParticipantTileView {
  return {
    id: p.id,
    displayName: String(p.attributes?.name ?? p.userId ?? "Participant"),
    isLocal: p.isLocal,
    isVideoOn: false,
    isAudioMuted: true,
    isScreenShare: isScreenShareParticipant(p),
    isHost: isHostStageParticipant(p)
  }
}

/** Same semantics as `aws-ivs-meet` `getParticipants` audio/video flags from `StageStream`. */
function mediaFlagsFromStreams(streams: StageStream[] | undefined) {
  const list = streams ?? []
  const audioStream = list.find((s) => s.streamType === StreamType.AUDIO)
  const videoStream = list.find((s) => s.streamType === StreamType.VIDEO)
  return {
    isAudioMuted: audioStream ? audioStream.isMuted : true,
    isVideoOn: videoStream ? !videoStream.isMuted : false
  }
}

function upsertStageStreams(
  prev: StreamsByParticipantId,
  participantId: string,
  streams: StageStream[]
): StreamsByParticipantId {
  const prevStreams = prev[participantId] ?? []
  const next = streams.reduce((acc, streamToUpsert) => {
    const idx = acc.findIndex((s) => s.streamType === streamToUpsert.streamType)
    if (idx === -1) return [...acc, streamToUpsert]
    const copy = acc.slice()
    copy[idx] = streamToUpsert
    return copy
  }, prevStreams)
  return { ...prev, [participantId]: next }
}

function removeStageStreams(
  prev: StreamsByParticipantId,
  participantId: string,
  streams: StageStream[]
): StreamsByParticipantId {
  const removeTypes = new Set(streams.map((s) => s.streamType))
  const prevStreams = prev[participantId] ?? []
  const filtered = prevStreams.filter((s) => !removeTypes.has(s.streamType))
  if (filtered.length === 0) {
    const { [participantId]: _, ...rest } = prev
    return rest
  }
  return { ...prev, [participantId]: filtered }
}

function compositeStreamFromStageStreams(streams: StageStream[] | undefined): MediaStream | null {
  if (!streams?.length) return null
  const tracks = streams
    .map((s) => s.mediaStreamTrack)
    .filter((t): t is MediaStreamTrack => Boolean(t) && t.readyState !== "ended")
  if (tracks.length === 0) return null
  return new MediaStream(tracks)
}

function streamsFingerprint(streams: StageStream[] | undefined): string {
  if (!streams?.length) return ""
  return streams
    .map((s) => `${s.streamType}:${s.mediaStreamTrack?.id ?? ""}:${s.isMuted ? 1 : 0}`)
    .join("|")
}

function tryPlayVideo(el: HTMLVideoElement) {
  void el.play().catch(() => {
    /* autoplay policies; user gesture may be required */
  })
}

export function IvsMeetingLive({
  session,
  capabilities,
  media,
  appearance,
  footerActions,
  recording,
  onLeave,
  className
}: IvsMeetingLiveProps) {
  const { token, displayToken, participantId, displayName, meetingId } = session
  const role = capabilities?.role ?? "user"
  const permissions = capabilities?.permissions
  const hideLocalParticipant = media?.hideLocalParticipant ?? false
  const autoPublishOnJoin = media?.autoPublishOnJoin ?? true
  const mirrorLocalVideo = media?.mirrorLocalVideo ?? true
  const mirrorRemoteVideo = media?.mirrorRemoteVideo ?? true

  const perms = useMemo(
    () => resolveMeetingPermissions(role, permissions),
    [role, permissions]
  )
  const stageStyle = useMemo((): CSSProperties | undefined => {
    if (!appearance?.backgroundColor) return undefined
    return { backgroundColor: appearance.backgroundColor }
  }, [appearance?.backgroundColor])

  const footerStyle = useMemo((): CSSProperties | undefined => {
    const style: CSSProperties = { ...appearance?.footerStyle }
    if (appearance?.footerBackgroundColor) {
      style.backgroundColor = appearance.footerBackgroundColor
    }
    return Object.keys(style).length > 0 ? style : undefined
  }, [appearance?.footerBackgroundColor, appearance?.footerStyle])
  // Latest values read by mount-once / async effects without re-subscribing.
  const permsRef = useRef(perms)
  permsRef.current = perms
  const autoPublishOnJoinRef = useRef(autoPublishOnJoin)
  autoPublishOnJoinRef.current = autoPublishOnJoin
  const skipInitialAudioMuteRef = useRef(false)
  const tokenRef = useRef(token)
  tokenRef.current = token
  const [participants, setParticipants] = useState<MeetingParticipantTileView[]>([])
  const [streamsByParticipantId, setStreamsByParticipantId] =
    useState<StreamsByParticipantId>({})
  const [joinError, setJoinError] = useState<string | null>(null)
  /** False until join + short settle so we don't flash waiting/error before remotes arrive. */
  const [stageReady, setStageReady] = useState(false)
  const stageReadyRef = useRef(false)
  stageReadyRef.current = stageReady
  const [localTileMessage, setLocalTileMessage] = useState<MeetingTileMessage | null>(null)
  const [playbackTileMessages, setPlaybackTileMessages] = useState<
    Record<string, MeetingTileMessage>
  >({})
  /** Bumps when local `MediaStream` video tracks change so toolbar reads `localStreamRef` (camera stop/start). */
  const [localMediaVersion, setLocalMediaVersion] = useState(0)
  const [screenShareOn, setScreenShareOn] = useState(false)
  const [activeSpeakerId, setActiveSpeakerId] = useState<string | null>(null)
  const [isFullscreen, setIsFullscreen] = useState(false)

  // Fullscreen targets just the presenter (screen-share) pane, not the whole shell.
  const presenterRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    const onChange = () => setIsFullscreen(document.fullscreenElement === presenterRef.current)
    document.addEventListener("fullscreenchange", onChange)
    return () => document.removeEventListener("fullscreenchange", onChange)
  }, [])
  const toggleFullscreen = useCallback(() => {
    const el = presenterRef.current
    if (!el) return
    if (document.fullscreenElement) {
      void document.exitFullscreen()
    } else {
      void el.requestFullscreen?.()
    }
  }, [])

  const stageRef = useRef<Stage | null>(null)
  const strategyRef = useRef<MinimalUserStageStrategy | null>(null)
  const localStreamRef = useRef<MediaStream | null>(null)

  // Screen share = a second, publish-only connection using the display token.
  const displayStageRef = useRef<Stage | null>(null)
  const displayStrategyRef = useRef<MinimalDisplayStageStrategy | null>(null)
  const screenStreamRef = useRef<MediaStream | null>(null)
  const videoEls = useRef(new Map<string, HTMLVideoElement | null>())
  const videoMonitorCleanupRef = useRef(new Map<string, () => void>())
  const videoRefCallbacksRef = useRef(
    new Map<string, { isLocal: boolean; callback: (el: HTMLVideoElement | null) => void }>()
  )
  const streamsRef = useRef(streamsByParticipantId)
  streamsRef.current = streamsByParticipantId

  const compositeStreamCacheRef = useRef(
    new Map<string, { fingerprint: string; stream: MediaStream | null }>()
  )

  /** After first local publish, default mic muted via IVS stream (matches product default). */
  const appliedInitialLocalAudioMuteRef = useRef(false)

  const syncVideoElementFromStreams = useCallback((participantId: string) => {
    const el = videoEls.current.get(participantId)
    if (!el) return
    const streams = streamsRef.current[participantId] ?? []
    const stageStreamTracks = streams
      .map((s) => s.mediaStreamTrack)
      .filter((t): t is MediaStreamTrack => Boolean(t))

    const existing = el.srcObject instanceof MediaStream ? el.srcObject : null
    const mediaStream = existing ?? new MediaStream()

    for (const t of mediaStream.getTracks()) {
      if (!stageStreamTracks.includes(t)) {
        mediaStream.removeTrack(t)
      }
    }
    const attached = new Set(mediaStream.getTracks())
    for (const t of stageStreamTracks) {
      if (!attached.has(t)) {
        mediaStream.addTrack(t)
      }
    }

    const hasTracks = mediaStream.getTracks().length > 0
    if (!hasTracks) {
      if (el.srcObject != null) {
        el.srcObject = null
      }
      return
    }

    // Only assign when the element isn't already bound to this MediaStream.
    // Reassigning srcObject (even to the same object) restarts decode → visible blink.
    // addTrack/removeTrack on an already-bound stream updates the element in place.
    if (el.srcObject !== mediaStream) {
      el.srcObject = mediaStream
      tryPlayVideo(el)
    }
  }, [])

  const setVideoRef = useCallback(
    (id: string, el: HTMLVideoElement | null, isLocal = false) => {
      const prevEl = videoEls.current.get(id)

      if (el === null) {
        if (prevEl !== undefined) {
          videoMonitorCleanupRef.current.get(id)?.()
          videoMonitorCleanupRef.current.delete(id)
          videoEls.current.delete(id)
          setPlaybackTileMessages((prev) => {
            if (!(id in prev)) return prev
            const { [id]: _, ...rest } = prev
            return rest
          })
        }
        return
      }

      if (el === prevEl) return

      videoMonitorCleanupRef.current.get(id)?.()
      videoMonitorCleanupRef.current.delete(id)

      // Drop any stale playback overlay from the previous <video> before remount evaluate.
      setPlaybackTileMessages((prev) => {
        if (!(id in prev)) return prev
        const { [id]: _, ...rest } = prev
        return rest
      })

      videoEls.current.set(id, el)
      syncVideoElementFromStreams(id)
      const cleanup = attachVideoPlaybackMonitor(
        el,
        id,
        isLocal,
        streamsRef,
        setPlaybackTileMessages
      )
      videoMonitorCleanupRef.current.set(id, cleanup)
    },
    [syncVideoElementFromStreams]
  )

  const bindVideoRef = useCallback(
    (id: string, isLocal: boolean) => {
      const cached = videoRefCallbacksRef.current.get(id)
      if (cached && cached.isLocal === isLocal) {
        return cached.callback
      }
      const callback = (el: HTMLVideoElement | null) => {
        setVideoRef(id, el, isLocal)
      }
      videoRefCallbacksRef.current.set(id, { isLocal, callback })
      return callback
    },
    [setVideoRef]
  )

  useEffect(() => {
    const resumePausedVideos = () => {
      for (const el of videoEls.current.values()) {
        if (el?.paused) {
          void el.play().catch(() => {
            /* autoplay policies */
          })
        }
      }
    }
    document.addEventListener("pointerdown", resumePausedVideos)
    return () => document.removeEventListener("pointerdown", resumePausedVideos)
  }, [])

  useEffect(() => {
    const ids = new Set<string>([
      ...Object.keys(streamsByParticipantId),
      ...videoEls.current.keys()
    ])
    for (const participantId of ids) {
      syncVideoElementFromStreams(participantId)
    }

    // Stream mute/remove does not always fire <video> events — clear playback errors when camera is off.
    setPlaybackTileMessages((prev) => {
      let changed = false
      const next = { ...prev }
      for (const id of Object.keys(prev)) {
        const video = streamsByParticipantId[id]?.find((s) => s.streamType === StreamType.VIDEO)
        const cameraOff =
          !video || video.isMuted || video.mediaStreamTrack?.readyState === "ended"
        if (cameraOff) {
          delete next[id]
          changed = true
        }
      }
      return changed ? next : prev
    })
  }, [streamsByParticipantId, syncVideoElementFromStreams])

  /** Acquire camera/mic (once) and publish — used at join and on promotion. */
  const acquireAndPublish = useCallback(async (canCam: boolean, canMic: boolean) => {
    if (!canCam && !canMic) return
    const strategy = strategyRef.current
    if (!strategy) return
    if (localStreamRef.current) {
      strategy.publish(localStreamRef.current)
      return
    }
    const ms = await navigator.mediaDevices.getUserMedia({
      video: canCam ? CAMERA_VIDEO_CONSTRAINTS : false,
      audio: canMic
    })
    if (!stageRef.current || !strategyRef.current) {
      ms.getTracks().forEach((t) => t.stop())
      return
    }
    localStreamRef.current = ms
    strategyRef.current.publish(ms)
    setLocalTileMessage(null)
    setLocalMediaVersion((n) => n + 1)
  }, [])

  // Establish (or re-establish) the user-stage connection for a given token.
  //
  // Capability changes (promote/demote) cannot use the SDK's `exchangeToken`:
  // it requires the new token to keep the same immutable `participantID`, but
  // every `CreateParticipantToken` mints a fresh one, so a re-minted token is
  // rejected as "incompatible". Instead we leave and rejoin in place. Because
  // this is internal to the block, React/UI state (open sidebar, layout) is
  // preserved and consumers simply update the `token` prop.
  const teardownRef = useRef<(() => void) | null>(null)

  const connect = useCallback((joinToken: string) => {
    teardownRef.current?.()
    teardownRef.current = null

    let cancelled = false
    let settleTimer: number | null = null
    setStageReady(false)
    setJoinError(null)

    const markStageReady = () => {
      if (cancelled) return
      if (settleTimer != null) {
        window.clearTimeout(settleTimer)
        settleTimer = null
      }
      setStageReady(true)
    }

    const scheduleStageReady = () => {
      if (cancelled) return
      if (settleTimer != null) window.clearTimeout(settleTimer)
      settleTimer = window.setTimeout(markStageReady, STAGE_SETTLE_MS)
    }

    const strategy = new MinimalUserStageStrategy()
    strategyRef.current = strategy
    const stage = new Stage(joinToken, strategy)
    stageRef.current = stage
    strategy.attachStage(stage)

    const onJoin = (p: StageParticipantInfo) => {
      setParticipants((prev) => {
        const rest = prev.filter((x) => x.id !== p.id)
        return [...rest, tileFromParticipant(p)].sort((a, b) => {
          if (a.isLocal && !b.isLocal) return -1
          if (!a.isLocal && b.isLocal) return 1
          return 0
        })
      })
      // Host already on stage: skip the rest of the settle wait.
      if (!p.isLocal && isHostStageParticipant(p)) {
        markStageReady()
      }
    }

    const onLeft = (p: StageParticipantInfo) => {
      setParticipants((prev) => prev.filter((x) => x.id !== p.id))
      compositeStreamCacheRef.current.delete(p.id)
      setStreamsByParticipantId((prev) => {
        const { [p.id]: _, ...rest } = prev
        return rest
      })
      const el = videoEls.current.get(p.id)
      if (el) {
        const ms = el.srcObject as MediaStream | null
        ms?.getTracks().forEach((t) => t.stop())
        el.srcObject = null
      }
    }

    const onStreamsAdded = (p: StageParticipantInfo, streams: StageStream[]) => {
      setStreamsByParticipantId((prev) => upsertStageStreams(prev, p.id, streams))

      if (p.isLocal && !appliedInitialLocalAudioMuteRef.current) {
        const audio = streams.find((s) => s.streamType === StreamType.AUDIO) as
          | LocalStageStream
          | undefined
        if (audio) {
          // Only default-mute mic on automatic join publish; manual toggles stay unmuted.
          if (autoPublishOnJoinRef.current && !skipInitialAudioMuteRef.current) {
            audio.setMuted(true)
          }
          appliedInitialLocalAudioMuteRef.current = true
          skipInitialAudioMuteRef.current = false
        }
      }
    }

    const onStreamsRemoved = (p: StageParticipantInfo, streams: StageStream[]) => {
      setStreamsByParticipantId((prev) => removeStageStreams(prev, p.id, streams))
    }

    const onStreamMuteChanged = (_p: StageParticipantInfo, stream: StageStream) => {
      setStreamsByParticipantId((prev) => upsertStageStreams(prev, _p.id, [stream]))
      // videoStopped / audioMuted on StageParticipantInfo update with mute; refresh
      // subscribe type (AUDIO_ONLY ↔ AUDIO_VIDEO) for remotes.
      if (!_p.isLocal) {
        stage.refreshStrategy()
      }
    }

    const onParticipantMetadataChanged = (p: StageParticipantInfo) => {
      if (p.isLocal) return
      stage.refreshStrategy()
    }

    const onErr = (err: { message?: string } | unknown) => {
      const msg =
        err && typeof err === "object" && "message" in err ? String(err.message) : String(err)
      const { canPublishCamera, canPublishMic } = permsRef.current
      const tileMsg = applyLocalMediaFailure(err instanceof Error ? err : new Error(msg), {
        camera: canPublishCamera,
        microphone: canPublishMic
      })
      if (tileMsg) {
        setLocalTileMessage(tileMsg)
        setJoinError(null)
        return
      }
      // Ignore transient stage noise until the join settle completes.
      if (!stageReadyRef.current) return
      setJoinError(msg)
    }

    stage.on(STAGE_PARTICIPANT_JOINED, onJoin)
    stage.on(STAGE_PARTICIPANT_LEFT, onLeft)
    stage.on(STAGE_PARTICIPANT_STREAMS_ADDED, onStreamsAdded)
    stage.on(STAGE_PARTICIPANT_STREAMS_REMOVED, onStreamsRemoved)
    stage.on(STAGE_STREAM_MUTE_CHANGED, onStreamMuteChanged)
    stage.on(STAGE_PARTICIPANT_METADATA_CHANGED, onParticipantMetadataChanged)
    stage.on(STAGE_ERROR, onErr)

    void (async () => {
      try {
        await stage.join()
        if (cancelled) return
        // Publish muted mic on join when enabled — camera stays off until the user
        // toggles it. IVS does not emit remote PARTICIPANT_JOINED until the peer
        // publishes, so a mic-only announce is required for hosts to appear with
        // camera off (avatar tile) to students.
        if (autoPublishOnJoinRef.current) {
          const { canPublishMic } = permsRef.current
          await acquireAndPublish(false, canPublishMic)
        }
        if (!cancelled) scheduleStageReady()
      } catch (e) {
        if (!cancelled) {
          const { canPublishCamera, canPublishMic } = permsRef.current
          const tileMsg = applyLocalMediaFailure(e, {
            camera: canPublishCamera,
            microphone: canPublishMic
          })
          if (tileMsg) {
            setLocalTileMessage(tileMsg)
            setJoinError(null)
          } else {
            setJoinError(e instanceof Error ? e.message : String(e))
          }
          markStageReady()
        }
      }
    })()

    teardownRef.current = () => {
      cancelled = true
      if (settleTimer != null) {
        window.clearTimeout(settleTimer)
        settleTimer = null
      }
      appliedInitialLocalAudioMuteRef.current = false
      skipInitialAudioMuteRef.current = false
      localStreamRef.current?.getTracks().forEach((t) => t.stop())
      localStreamRef.current = null
      strategy.unpublish()
      stage.off(STAGE_PARTICIPANT_JOINED, onJoin)
      stage.off(STAGE_PARTICIPANT_LEFT, onLeft)
      stage.off(STAGE_PARTICIPANT_STREAMS_ADDED, onStreamsAdded)
      stage.off(STAGE_PARTICIPANT_STREAMS_REMOVED, onStreamsRemoved)
      stage.off(STAGE_STREAM_MUTE_CHANGED, onStreamMuteChanged)
      stage.off(STAGE_PARTICIPANT_METADATA_CHANGED, onParticipantMetadataChanged)
      stage.off(STAGE_ERROR, onErr)
      void stage.leave()
      stageRef.current = null
      strategyRef.current = null
      setParticipants([])
      setStreamsByParticipantId({})
      setLocalTileMessage(null)
      setPlaybackTileMessages({})
      setStageReady(false)
      videoRefCallbacksRef.current.clear()
      for (const cleanup of videoMonitorCleanupRef.current.values()) {
        cleanup()
      }
      videoMonitorCleanupRef.current.clear()
      compositeStreamCacheRef.current.clear()
    }
  }, [acquireAndPublish])

  // Join on mount; leave on unmount.
  useEffect(() => {
    connect(tokenRef.current)
    return () => {
      teardownRef.current?.()
      teardownRef.current = null
    }
  }, [connect])

  const localIvsId = useMemo(() => participants.find((p) => p.isLocal)?.id, [participants])

  const participantsForGrid = useMemo(() => {
    const cache = compositeStreamCacheRef.current
    return participants.map((p) => {
      const streams = streamsByParticipantId[p.id]
      const flags = mediaFlagsFromStreams(streams)
      const fp = streamsFingerprint(streams)
      const prev = cache.get(p.id)
      let audioActivityStream: MediaStream | null
      if (prev && prev.fingerprint === fp) {
        audioActivityStream = prev.stream
      } else {
        audioActivityStream = compositeStreamFromStageStreams(streams)
        cache.set(p.id, { fingerprint: fp, stream: audioActivityStream })
      }
      return {
        ...p,
        ...flags,
        audioActivityStream,
        tileMessage:
          p.isLocal && localTileMessage
            ? localTileMessage
            : playbackTileMessages[p.id] ?? p.tileMessage
      }
    })
  }, [participants, streamsByParticipantId, localTileMessage, playbackTileMessages])

  const screenTiles = useMemo(
    () => participantsForGrid.filter((p) => p.isScreenShare),
    [participantsForGrid]
  )
  const cameraTiles = useMemo(
    () =>
      participantsForGrid.filter(
        (p) => !p.isScreenShare && !(hideLocalParticipant && p.isLocal)
      ),
    [participantsForGrid, hideLocalParticipant]
  )

  const hostCameraTiles = useMemo(
    () => cameraTiles.filter((p) => p.isHost),
    [cameraTiles]
  )

  const isSoloHost = useMemo(() => {
    if (screenTiles.length > 0) return false
    if (cameraTiles.length !== 1) return false
    return Boolean(cameraTiles[0]?.isHost)
  }, [screenTiles.length, cameraTiles])

  /** 1:1 host + student — keep the host featured (classroom). */
  const isPinnedHostLayout = useMemo(() => {
    if (screenTiles.length > 0 || isSoloHost) return false
    return hostCameraTiles.length === 1 && cameraTiles.length === 2
  }, [screenTiles.length, isSoloHost, hostCameraTiles.length, cameraTiles.length])

  /** Multiple hosts — switch the big tile to whoever is speaking. */
  const isMultiHostSpeakerSpotlight = useMemo(() => {
    if (screenTiles.length > 0 || isSoloHost || isPinnedHostLayout) return false
    return hostCameraTiles.length >= 2
  }, [screenTiles.length, isSoloHost, isPinnedHostLayout, hostCameraTiles.length])

  /** 3+ people or co-presenters — active speaker drives the big tile. */
  const isOpenSpeakerSpotlight = useMemo(() => {
    if (screenTiles.length > 0 || isSoloHost || isPinnedHostLayout || isMultiHostSpeakerSpotlight) {
      return false
    }
    return cameraTiles.length >= 2
  }, [
    screenTiles.length,
    isSoloHost,
    isPinnedHostLayout,
    isMultiHostSpeakerSpotlight,
    cameraTiles.length
  ])

  const speakerSpotlightInputs = useMemo(() => {
    if (isMultiHostSpeakerSpotlight) {
      return hostCameraTiles.map((p) => ({
        id: p.id,
        stream: p.audioActivityStream,
        isAudioMuted: p.isAudioMuted,
        isHost: true
      }))
    }
    if (isOpenSpeakerSpotlight) {
      return cameraTiles.map((p) => ({
        id: p.id,
        stream: p.audioActivityStream,
        isAudioMuted: p.isAudioMuted,
        isHost: p.isHost
      }))
    }
    return []
  }, [isMultiHostSpeakerSpotlight, isOpenSpeakerSpotlight, hostCameraTiles, cameraTiles])

  useEffect(() => {
    if (!isMultiHostSpeakerSpotlight && !isOpenSpeakerSpotlight) {
      setActiveSpeakerId(null)
      return
    }

    return trackActiveSpeaker(speakerSpotlightInputs, setActiveSpeakerId)
  }, [isMultiHostSpeakerSpotlight, isOpenSpeakerSpotlight, speakerSpotlightInputs])

  const presenterLayout = useMemo(() => {
    if (screenTiles.length > 0) {
      return {
        featuredTiles: screenTiles,
        sidebarTiles: cameraTiles
      }
    }
    if (isSoloHost) {
      return {
        featuredTiles: cameraTiles,
        sidebarTiles: [] as typeof cameraTiles
      }
    }
    if (isPinnedHostLayout) {
      const hostTile = hostCameraTiles[0]
      if (!hostTile) {
        return { featuredTiles: [] as typeof cameraTiles, sidebarTiles: cameraTiles }
      }
      return {
        featuredTiles: [hostTile],
        sidebarTiles: cameraTiles.filter((p) => p.id !== hostTile.id)
      }
    }

    const spotlightPool = isMultiHostSpeakerSpotlight ? hostCameraTiles : cameraTiles
    if (isMultiHostSpeakerSpotlight || isOpenSpeakerSpotlight) {
      const fallbackId =
        spotlightPool.find((p) => p.isHost)?.id ?? spotlightPool[0]?.id ?? null
      const featuredId =
        activeSpeakerId && cameraTiles.some((p) => p.id === activeSpeakerId)
          ? activeSpeakerId
          : fallbackId
      const featuredTile =
        cameraTiles.find((p) => p.id === featuredId) ??
        spotlightPool.find((p) => p.id === featuredId) ??
        spotlightPool[0]
      if (featuredTile) {
        return {
          featuredTiles: [featuredTile],
          sidebarTiles: cameraTiles.filter((p) => p.id !== featuredTile.id)
        }
      }
    }

    // No spotlight match — still prefer featuring someone so we don't fall through to the
    // unfiltered grid (which would re-show a hidden local participant).
    if (hostCameraTiles.length > 0) {
      const hostTile = hostCameraTiles[0]!
      return {
        featuredTiles: [hostTile],
        sidebarTiles: cameraTiles.filter((p) => p.id !== hostTile.id)
      }
    }
    if (cameraTiles.length > 0) {
      const [first, ...rest] = cameraTiles
      return {
        featuredTiles: [first!],
        sidebarTiles: rest
      }
    }
    return { featuredTiles: [] as typeof cameraTiles, sidebarTiles: [] as typeof cameraTiles }
  }, [
    screenTiles,
    cameraTiles,
    hostCameraTiles,
    isSoloHost,
    isPinnedHostLayout,
    isMultiHostSpeakerSpotlight,
    isOpenSpeakerSpotlight,
    activeSpeakerId
  ])

  const isPresenterLayout = presenterLayout.featuredTiles.length > 0

  /** Tiles shown in the non-presenter grid — respects `hideLocalParticipant`. */
  const gridParticipants = useMemo(
    () =>
      participantsForGrid.filter(
        (p) => !(hideLocalParticipant && p.isLocal)
      ),
    [participantsForGrid, hideLocalParticipant]
  )

  const showWaitingForHost =
    screenTiles.length === 0 && hostCameraTiles.length === 0

  const effectiveCta = appearance?.ctaColor ?? DEFAULT_IVS_MEETING_CTA

  const toggleLocalStreamMuted = useCallback((streamType: StreamType, mute: boolean) => {
    if (!localIvsId) {
      return
    }
    const streams = streamsByParticipantId[localIvsId]
    const stream = streams?.find((s) => s.streamType === streamType) as LocalStageStream | undefined
    if (stream) {
      stream.setMuted(mute)
    }
  }, [localIvsId, streamsByParticipantId])

  const localMedia = useMemo(() => {
    if (!localIvsId) return { micOn: false, camOn: false }
    const { isAudioMuted } = mediaFlagsFromStreams(streamsByParticipantId[localIvsId])
    const ms = localStreamRef.current
    const hasLiveVideo = Boolean(ms?.getVideoTracks().some((t) => t.readyState === "live"))
    return { micOn: !isAudioMuted, camOn: hasLiveVideo }
  }, [localIvsId, streamsByParticipantId, localMediaVersion])

  const handleToggleMic = useCallback(async () => {
    if (!perms.canPublishMic) return
    const strategy = strategyRef.current
    if (!strategy) return

    const ms = localStreamRef.current
    const hasLiveAudio = Boolean(ms?.getAudioTracks().some((t) => t.readyState === "live"))

    if (!ms || !hasLiveAudio) {
      try {
        if (!ms) {
          skipInitialAudioMuteRef.current = true
          await acquireAndPublish(false, true)
        } else {
          skipInitialAudioMuteRef.current = true
          const aOnly = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
          const at = aOnly.getAudioTracks()[0]
          if (!at) {
            setLocalTileMessage({
              variant: "error",
              text: "No microphone found",
              hint: "Connect a microphone and try again."
            })
            setLocalMediaVersion((n) => n + 1)
            return
          }
          ms.addTrack(at)
          strategy.publish(ms)
          setLocalTileMessage(null)
        }
        setLocalMediaVersion((n) => n + 1)
      } catch (e) {
        const tileMsg = applyLocalMediaFailure(e, { camera: false, microphone: true })
        if (tileMsg) {
          setLocalTileMessage(tileMsg)
          setJoinError(null)
        } else {
          setJoinError(e instanceof Error ? e.message : String(e))
        }
        skipInitialAudioMuteRef.current = false
      }
      return
    }

    const willMute = localMedia.micOn
    toggleLocalStreamMuted(StreamType.AUDIO, willMute)
    // After unmute, refresh publish so remotes pick up live audio (same path camera uses).
    if (!willMute && ms) {
      strategy.publish(ms)
    }
    setLocalMediaVersion((n) => n + 1)
  }, [
    perms.canPublishMic,
    localMedia.micOn,
    toggleLocalStreamMuted,
    acquireAndPublish
  ])

  const handleToggleCamera = useCallback(async () => {
    if (!perms.canPublishCamera) return
    const strategy = strategyRef.current
    if (!strategy) return
    let ms = localStreamRef.current

    if (!ms) {
      try {
        await acquireAndPublish(true, false)
        setLocalMediaVersion((n) => n + 1)
        setLocalTileMessage(null)
      } catch (e) {
        const tileMsg = applyLocalMediaFailure(e, { camera: true, microphone: false })
        if (tileMsg) {
          setLocalTileMessage(tileMsg)
          setJoinError(null)
        } else {
          setJoinError(e instanceof Error ? e.message : String(e))
        }
      }
      return
    }

    const videoTracks = [...ms.getVideoTracks()]
    const hasLiveVideo = videoTracks.some((t) => t.readyState === "live")

    if (hasLiveVideo) {
      for (const t of videoTracks) {
        t.stop()
        try {
          ms.removeTrack(t)
        } catch {
          /* track may already be detached */
        }
      }
      strategy.publish(ms)
      setLocalMediaVersion((n) => n + 1)
      return
    }

    try {
      const vOnly = await navigator.mediaDevices.getUserMedia({
        video: CAMERA_VIDEO_CONSTRAINTS,
        audio: false
      })
      const vt = vOnly.getVideoTracks()[0]
      if (!vt) {
        setLocalTileMessage({
          variant: "error",
          text: "No camera found",
          hint: "Connect a camera and try again."
        })
        setLocalMediaVersion((n) => n + 1)
        return
      }
      ms.addTrack(vt)
      strategy.publish(ms)
      setLocalTileMessage(null)
    } catch (e) {
      const tileMsg = applyLocalMediaFailure(e, { camera: true, microphone: false })
      if (tileMsg) {
        setLocalTileMessage(tileMsg)
        setJoinError(null)
      } else {
        setJoinError(e instanceof Error ? e.message : String(e))
      }
    }
    setLocalMediaVersion((n) => n + 1)
  }, [perms.canPublishCamera, localMedia.camOn, acquireAndPublish])

  const stopScreenShare = useCallback(() => {
    displayStrategyRef.current?.unpublish()
    void displayStageRef.current?.leave()
    displayStageRef.current = null
    displayStrategyRef.current = null
    screenStreamRef.current?.getTracks().forEach((t) => t.stop())
    screenStreamRef.current = null
    setScreenShareOn(false)
  }, [])

  const handleToggleScreenShare = useCallback(async () => {
    if (screenShareOn) {
      stopScreenShare()
      return
    }
    if (!displayToken) {
      setJoinError("Screen share requires a display token from your backend.")
      return
    }

    let shared: MediaStream | null = null
    try {
      shared = await navigator.mediaDevices.getDisplayMedia({
        video: SCREEN_VIDEO_CONSTRAINTS,
        audio: SCREEN_AUDIO_CONSTRAINTS
      })
      const track = shared.getVideoTracks()[0]
      if (!track) {
        shared.getTracks().forEach((t) => t.stop())
        setJoinError("Screen share: no video track from browser")
        return
      }
      track.contentHint = "detail"
      // Browser-native "Stop sharing" (or track ending) tears everything down.
      track.addEventListener("ended", stopScreenShare, { once: true })
      screenStreamRef.current = shared

      // Open a second, publish-only connection with the display token and
      // publish the screen track. Everyone else already subscribes to the
      // display group on their user stage, so they receive it automatically.
      const strategy = new MinimalDisplayStageStrategy()
      const stage = new Stage(displayToken, strategy)
      strategy.attachStage(stage)
      displayStrategyRef.current = strategy
      displayStageRef.current = stage

      stage.on(
        STAGE_PARTICIPANT_PUBLISH_STATE_CHANGED,
        (p: StageParticipantInfo, state: StageParticipantPublishState) => {
          if (p.isLocal && state === StageParticipantPublishState.ERRORED) {
            setJoinError("Screen share failed to publish to the stage.")
            stopScreenShare()
          }
        }
      )
      stage.on(STAGE_ERROR, (err: { message?: string } | unknown) => {
        const msg =
          err && typeof err === "object" && "message" in err
            ? String(err.message)
            : String(err)
        setJoinError(`Screen share: ${msg}`)
      })

      await stage.join()
      strategy.publish(shared)
      setScreenShareOn(true)
      setJoinError(null)
    } catch (e) {
      shared?.getTracks().forEach((t) => t.stop())
      screenStreamRef.current = null
      stopScreenShare()
      if (!(e instanceof DOMException && e.name === "NotAllowedError")) {
        setJoinError(e instanceof Error ? e.message : String(e))
      }
    }
  }, [displayToken, screenShareOn, stopScreenShare])

  const handleLeave = useCallback(() => {
    stopScreenShare()
    localStreamRef.current?.getTracks().forEach((t) => t.stop())
    localStreamRef.current = null
    void stageRef.current?.leave()
    onLeave()
  }, [onLeave, stopScreenShare])

  useEffect(() => {
    // Ensure the display connection is closed if the component unmounts mid-share.
    return () => {
      displayStrategyRef.current?.unpublish()
      void displayStageRef.current?.leave()
      displayStageRef.current = null
      displayStrategyRef.current = null
      screenStreamRef.current?.getTracks().forEach((t) => t.stop())
      screenStreamRef.current = null
    }
  }, [])

  // React to a token change (promote/demote): rejoin in place with the new
  // capabilities. `appliedTokenRef` starts at the token the mount effect joined
  // with, so we only reconnect when the prop actually changes.
  const appliedTokenRef = useRef(token)
  useEffect(() => {
    if (token === appliedTokenRef.current) return
    appliedTokenRef.current = token
    // Demotion: drop any active screen share the user is no longer allowed to do.
    if (!permsRef.current.canShareScreen) stopScreenShare()
    connect(token)
  }, [token, connect, stopScreenShare])

  const handleVideoLoadedData = useCallback((event: SyntheticEvent<HTMLVideoElement>) => {
    void event.currentTarget.play().catch(() => {
      /* autoplay policies; user gesture may be required */
    })
  }, [])

  const renderVideoSlot = useCallback(
    (id: string) => {
      const isLocal = localIvsId != null && id === localIvsId
      const isScreenShare = participants.some((p) => p.id === id && p.isScreenShare)
      const mirror = !isScreenShare && (isLocal ? mirrorLocalVideo : mirrorRemoteVideo)
      return (
        <video
          ref={bindVideoRef(id, isLocal)}
          playsInline
          autoPlay
          muted={isLocal}
          onLoadedData={handleVideoLoadedData}
          className={cn(
            "h-full w-full",
            appearance?.videoClassName ?? "bg-black",
            mirror && "-scale-x-100"
          )}
          style={
            appearance?.backgroundColor
              ? { backgroundColor: appearance.backgroundColor }
              : undefined
          }
        />
      )
    },
    [
      appearance?.backgroundColor,
      appearance?.videoClassName,
      bindVideoRef,
      handleVideoLoadedData,
      localIvsId,
      mirrorLocalVideo,
      mirrorRemoteVideo,
      participants
    ]
  )

  return (
    <div
      className={cn(
        "flex h-full w-full min-h-0 min-w-0 flex-col gap-2",
        className
      )}
    >
      {joinError && stageReady && !isMediaPermissionMessage(joinError) ? (
        <p className="shrink-0 text-sm text-red-600" role="alert">
          {joinError}
        </p>
      ) : null}

      <MeetingRoom
        session={{ meetingId, roomId: "main" }}
        localParticipant={{ id: participantId, displayName }}
        className={cn(
          "min-h-0 flex-1 rounded-xl",
          !appearance?.backgroundColor && "bg-card",
          appearance?.roomClassName
        )}
        style={stageStyle}
      >
        <div className="flex min-h-0 flex-1 flex-col gap-3" style={stageStyle}>
          <div
            className={cn(
              "flex min-h-0 min-w-0 flex-1 flex-col gap-3",
              appearance?.stageClassName
            )}
            style={stageStyle}
          >
            {!stageReady ? (
              <div
                className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 rounded-xl px-6 text-center"
                style={stageStyle}
                role="status"
                aria-live="polite"
                aria-busy="true"
              >
                <div
                  className="size-8 animate-spin rounded-full border-2 border-zinc-600 border-t-zinc-200"
                  aria-hidden
                />
                <p className="text-sm font-medium text-zinc-200">Joining session…</p>
              </div>
            ) : showWaitingForHost ? (
              <div
                className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 rounded-xl px-6 text-center"
                style={stageStyle}
                role="status"
                aria-live="polite"
              >
                <p className="text-base font-medium text-zinc-100">Waiting for the host</p>
                <p className="max-w-sm text-sm text-zinc-400">
                  You’re in the classroom. The session will begin when a host joins.
                </p>
              </div>
            ) : isPresenterLayout ? (
              <div
                className={cn(
                  "flex min-h-0 flex-1 flex-col gap-3",
                  presenterLayout.sidebarTiles.length > 0 && "md:flex-row"
                )}
              >
                {/* Featured (screen share / spotlight): full remaining height; on mobile always above tiles */}
                <div
                  ref={presenterRef}
                  className={cn(
                    "relative flex min-h-0 min-w-0 flex-1 flex-col gap-3",
                    presenterLayout.sidebarTiles.length > 0 && "min-h-[42vh] md:min-h-0 md:flex-[7]",
                    isFullscreen && "bg-black p-2"
                  )}
                >
                  {presenterLayout.featuredTiles.map((p) => (
                    <MeetingParticipantTile
                      key={p.id}
                      {...p}
                      ctaColor={effectiveCta}
                      videoSlot={renderVideoSlot(p.id)}
                      videoFit={p.isScreenShare ? "contain" : "cover"}
                      fill
                      className="min-h-0 flex-1"
                    />
                  ))}
                  <button
                    type="button"
                    onClick={toggleFullscreen}
                    className="absolute right-3 top-3 z-10 inline-flex items-center justify-center rounded-md bg-black/60 p-2 text-white transition-colors hover:bg-black/80"
                    aria-label={isFullscreen ? "Exit full screen" : "Full screen"}
                  >
                    {isFullscreen ? (
                      <Minimize className="size-4" />
                    ) : (
                      <Maximize className="size-4" />
                    )}
                  </button>
                </div>
                {presenterLayout.sidebarTiles.length > 0 ? (
                  <div
                    className={cn(
                      // Mobile: stack under featured, scroll vertically. Desktop: side column.
                      "flex min-h-0 flex-col gap-3 overflow-y-auto",
                      "max-h-[38%] shrink-0",
                      "md:max-h-none md:w-[30%] md:max-w-[340px] md:shrink-0"
                    )}
                  >
                    {presenterLayout.sidebarTiles.map((p) => (
                      <div key={p.id} className="w-full shrink-0">
                        <MeetingParticipantTile
                          {...p}
                          ctaColor={effectiveCta}
                          videoSlot={renderVideoSlot(p.id)}
                        />
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="min-h-0 flex-1 overflow-y-auto" style={stageStyle}>
                <MeetingVideoGrid
                  className="h-full min-h-0"
                  ctaColor={effectiveCta}
                  participants={gridParticipants}
                  renderVideoSlot={renderVideoSlot}
                />
              </div>
            )}
          </div>
          <MeetingControlsBar
            micOn={localMedia.micOn}
            cameraOn={localMedia.camOn}
            onToggleMic={handleToggleMic}
            onToggleCamera={handleToggleCamera}
            micDisabled={!perms.canPublishMic}
            cameraDisabled={!perms.canPublishCamera}
            screenShareOn={screenShareOn}
            onToggleScreenShare={handleToggleScreenShare}
            screenShareDisabled={!(displayToken && perms.canShareScreen)}
            recordingOn={recording?.isRecording}
            onToggleRecording={
              recording && perms.canRecord ? () => void recording.onToggle() : undefined
            }
            recordingDisabled={!perms.canRecord || recording?.disabled}
            recordingLoading={recording?.isLoading}
            actions={footerActions}
            onLeave={handleLeave}
            className={appearance?.footerClassName}
            style={footerStyle}
            buttonClassName={appearance?.footerButtonClassName}
          />
        </div>
      </MeetingRoom>
    </div>
  )
}
