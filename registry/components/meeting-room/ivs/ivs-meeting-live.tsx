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
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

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
  type MeetingRole
} from "../types"

import {
  CAMERA_VIDEO_CONSTRAINTS,
  SCREEN_AUDIO_CONSTRAINTS,
  SCREEN_VIDEO_CONSTRAINTS
} from "./media-quality"
import { MinimalDisplayStageStrategy } from "./minimal-display-stage-strategy"
import { MinimalUserStageStrategy } from "./minimal-user-stage-strategy"

const {
  STAGE_PARTICIPANT_JOINED,
  STAGE_PARTICIPANT_LEFT,
  STAGE_PARTICIPANT_STREAMS_ADDED,
  STAGE_PARTICIPANT_STREAMS_REMOVED,
  STAGE_PARTICIPANT_PUBLISH_STATE_CHANGED,
  STAGE_STREAM_MUTE_CHANGED,
  ERROR: STAGE_ERROR
} = StageEvents

export type IvsMeetingLiveProps = {
  /** Participant JWT from your backend (`CreateParticipantToken`). */
  token: string
  /**
   * Display-group JWT for screen sharing (same stage ARN, `userId-display`).
   * When provided, a screen-share toggle is shown; sharing opens a second
   * publish-only connection so the screen appears as its own participant tile.
   */
  displayToken?: string
  /** Stable id for your app / token row (e.g. correlates with `MeetingRoom` local participant). */
  participantId: string
  displayName: string
  meetingId: string
  onLeave: () => void
  /**
   * Coarse role used to derive capabilities. Defaults to `"user"` (subscribe-only).
   * `"host"` can publish camera/mic and share screen.
   */
  role?: MeetingRole
  /**
   * Per-capability overrides on top of the role defaults — e.g. grant a `user`
   * mic with `{ canPublishMic: true }` without inventing a new role.
   */
  permissions?: Partial<MeetingPermissions>
  /**
   * Extra footer buttons owned by the host app (participants, chat, raise hand…).
   * The block just renders them and fires `onClick`; the app owns any panel/modal
   * — including the participants list, which is intentionally not part of this block.
   */
  footerActions?: MeetingFooterAction[]
  /**
   * Host CTA color (hex) for Meet-style speaking rings / tile audio halo (`--tile-audio-color`).
   */
  ctaColor?: string
  /**
   * Classes on the **root** wrapper (fills parent: use `h-full min-h-0`, `flex-1`, etc. as your layout needs).
   * The inner `MeetingRoom` always stretches (`min-h-0 flex-1`) within this root.
   */
  className?: string
}

const DEFAULT_IVS_MEETING_CTA = "#22c55e"

type StreamsByParticipantId = Record<string, StageStream[]>

function isScreenShareParticipant(p: StageParticipantInfo): boolean {
  return (
    p.attributes?.participantGroup === "display" ||
    p.attributes?.mediaType === "screen"
  )
}

function tileFromParticipant(p: StageParticipantInfo): MeetingParticipantTileView {
  return {
    id: p.id,
    displayName: String(p.attributes?.name ?? p.userId ?? "Participant"),
    isLocal: p.isLocal,
    isVideoOn: false,
    isAudioMuted: true,
    isScreenShare: isScreenShareParticipant(p)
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
  token,
  displayToken,
  participantId,
  displayName,
  meetingId,
  onLeave,
  role = "user",
  permissions,
  footerActions,
  className,
  ctaColor
}: IvsMeetingLiveProps) {
  const perms = useMemo(
    () => resolveMeetingPermissions(role, permissions),
    [role, permissions]
  )
  // Latest values read by mount-once / async effects without re-subscribing.
  const permsRef = useRef(perms)
  permsRef.current = perms
  const tokenRef = useRef(token)
  tokenRef.current = token
  const [participants, setParticipants] = useState<MeetingParticipantTileView[]>([])
  const [streamsByParticipantId, setStreamsByParticipantId] =
    useState<StreamsByParticipantId>({})
  const [joinError, setJoinError] = useState<string | null>(null)
  /** Bumps when local `MediaStream` video tracks change so toolbar reads `localStreamRef` (camera stop/start). */
  const [localMediaVersion, setLocalMediaVersion] = useState(0)
  const [screenShareOn, setScreenShareOn] = useState(false)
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

    const mediaStream =
      el.srcObject instanceof MediaStream ? el.srcObject : new MediaStream()
    const mediaStreamTracks = mediaStream.getTracks()

    for (const t of mediaStreamTracks) {
      if (!stageStreamTracks.includes(t)) {
        mediaStream.removeTrack(t)
      }
    }
    for (const t of stageStreamTracks) {
      if (!mediaStreamTracks.includes(t)) {
        mediaStream.addTrack(t)
      }
    }

    if (mediaStream.getTracks().length > 0) {
      el.srcObject = mediaStream
      tryPlayVideo(el)
    } else {
      el.srcObject = null
    }
  }, [])

  const setVideoRef = useCallback(
    (id: string, el: HTMLVideoElement | null) => {
      if (el) {
        videoEls.current.set(id, el)
        syncVideoElementFromStreams(id)
      } else {
        videoEls.current.delete(id)
      }
    },
    [syncVideoElementFromStreams]
  )

  useEffect(() => {
    for (const participantId of Object.keys(streamsByParticipantId)) {
      syncVideoElementFromStreams(participantId)
    }
    for (const participantId of videoEls.current.keys()) {
      const streams = streamsByParticipantId[participantId]
      if (!streams?.length) {
        const el = videoEls.current.get(participantId)
        if (el) el.srcObject = null
      }
    }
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
          audio.setMuted(true)
          appliedInitialLocalAudioMuteRef.current = true
        }
      }
    }

    const onStreamsRemoved = (p: StageParticipantInfo, streams: StageStream[]) => {
      setStreamsByParticipantId((prev) => removeStageStreams(prev, p.id, streams))
    }

    const onStreamMuteChanged = (_p: StageParticipantInfo, stream: StageStream) => {
      setStreamsByParticipantId((prev) => upsertStageStreams(prev, _p.id, [stream]))
    }

    const onErr = (err: { message?: string } | unknown) => {
      const msg =
        err && typeof err === "object" && "message" in err ? String(err.message) : String(err)
      setJoinError(msg)
    }

    stage.on(STAGE_PARTICIPANT_JOINED, onJoin)
    stage.on(STAGE_PARTICIPANT_LEFT, onLeft)
    stage.on(STAGE_PARTICIPANT_STREAMS_ADDED, onStreamsAdded)
    stage.on(STAGE_PARTICIPANT_STREAMS_REMOVED, onStreamsRemoved)
    stage.on(STAGE_STREAM_MUTE_CHANGED, onStreamMuteChanged)
    stage.on(STAGE_ERROR, onErr)

    void (async () => {
      try {
        await stage.join()
        if (cancelled) return
        // Subscribe-only role (e.g. "user"): acquireAndPublish no-ops; we just subscribe.
        const { canPublishCamera, canPublishMic } = permsRef.current
        await acquireAndPublish(canPublishCamera, canPublishMic)
      } catch (e) {
        if (!cancelled) {
          setJoinError(e instanceof Error ? e.message : String(e))
        }
      }
    })()

    teardownRef.current = () => {
      cancelled = true
      appliedInitialLocalAudioMuteRef.current = false
      localStreamRef.current?.getTracks().forEach((t) => t.stop())
      localStreamRef.current = null
      strategy.unpublish()
      stage.off(STAGE_PARTICIPANT_JOINED, onJoin)
      stage.off(STAGE_PARTICIPANT_LEFT, onLeft)
      stage.off(STAGE_PARTICIPANT_STREAMS_ADDED, onStreamsAdded)
      stage.off(STAGE_PARTICIPANT_STREAMS_REMOVED, onStreamsRemoved)
      stage.off(STAGE_STREAM_MUTE_CHANGED, onStreamMuteChanged)
      stage.off(STAGE_ERROR, onErr)
      void stage.leave()
      stageRef.current = null
      strategyRef.current = null
      setParticipants([])
      setStreamsByParticipantId({})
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
        audioActivityStream
      }
    })
  }, [participants, streamsByParticipantId])

  const screenTiles = useMemo(
    () => participantsForGrid.filter((p) => p.isScreenShare),
    [participantsForGrid]
  )
  const cameraTiles = useMemo(
    () => participantsForGrid.filter((p) => !p.isScreenShare),
    [participantsForGrid]
  )
  const isPresenting = screenTiles.length > 0

  const effectiveCta = ctaColor ?? DEFAULT_IVS_MEETING_CTA

  const toggleLocalStreamMuted = useCallback((streamType: StreamType, mute: boolean) => {
    if (!localIvsId) return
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

  const handleToggleMic = useCallback(() => {
    if (!perms.canPublishMic) return
    toggleLocalStreamMuted(StreamType.AUDIO, localMedia.micOn)
  }, [perms.canPublishMic, localMedia.micOn, toggleLocalStreamMuted])

  const handleToggleCamera = useCallback(async () => {
    if (!perms.canPublishCamera) return
    const ms = localStreamRef.current
    const strategy = strategyRef.current
    if (!ms || !strategy) return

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
        setJoinError("Camera: no video track from device")
        setLocalMediaVersion((n) => n + 1)
        return
      }
      ms.addTrack(vt)
      strategy.publish(ms)
      setJoinError(null)
    } catch (e) {
      setJoinError(e instanceof Error ? e.message : String(e))
    }
    setLocalMediaVersion((n) => n + 1)
  }, [perms.canPublishCamera])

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

  const renderVideoSlot = useCallback(
    (id: string) => {
      const isLocal = localIvsId != null && id === localIvsId
      return (
        <video
          ref={(el) => setVideoRef(id, el)}
          playsInline
          muted={isLocal}
          className="h-full w-full bg-black"
        />
      )
    },
    [localIvsId, setVideoRef]
  )

  return (
    <div
      className={cn(
        "flex h-full w-full min-h-0 min-w-0 flex-col gap-2",
        className
      )}
    >
      {joinError ? (
        <p className="shrink-0 text-sm text-red-600" role="alert">
          {joinError}
        </p>
      ) : null}

      <MeetingRoom
        session={{ meetingId, roomId: "main" }}
        localParticipant={{ id: participantId, displayName }}
        className="min-h-0 flex-1 rounded-xl border border-border bg-card"
      >
        <div className="flex min-h-0 flex-1 flex-col gap-3 p-3">
          <div className="flex min-h-0 flex-1 gap-3">
            <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
              {isPresenting ? (
                <div className="flex min-h-0 flex-1 flex-col gap-3 md:flex-row">
                  <div
                    ref={presenterRef}
                    className={cn(
                      "relative flex min-h-0 min-w-0 flex-col gap-3 md:flex-[7]",
                      isFullscreen && "bg-black p-2"
                    )}
                  >
                    {screenTiles.map((p) => (
                      <MeetingParticipantTile
                        key={p.id}
                        {...p}
                        ctaColor={effectiveCta}
                        videoSlot={renderVideoSlot(p.id)}
                        videoFit="contain"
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
                  <div className="flex min-h-0 shrink-0 gap-3 overflow-x-auto md:w-[30%] md:max-w-[340px] md:flex-col md:overflow-y-auto md:overflow-x-visible">
                    {cameraTiles.map((p) => (
                      <div key={p.id} className="w-44 shrink-0 md:w-full">
                        <MeetingParticipantTile
                          {...p}
                          ctaColor={effectiveCta}
                          videoSlot={renderVideoSlot(p.id)}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="min-h-0 flex-1 overflow-y-auto">
                  <MeetingVideoGrid
                    className="h-full min-h-0"
                    ctaColor={effectiveCta}
                    participants={participantsForGrid}
                    renderVideoSlot={renderVideoSlot}
                  />
                </div>
              )}
            </div>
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
            actions={footerActions}
            onLeave={handleLeave}
          />
        </div>
      </MeetingRoom>
    </div>
  )
}
