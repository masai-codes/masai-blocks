"use client"

import { Mic, MicOff, VideoOff } from "lucide-react"
import { useEffect, useRef, type CSSProperties } from "react"

import { cn } from "@/lib/utils"

import { analyzeMeetTileAudio } from "./ivs/meeting-tile-analyze-audio"
import type { MeetingParticipantTileProps } from "./types"

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase()
  }
  return name.slice(0, 2).toUpperCase() || "?"
}

/** `r, g, b` for `rgba(var(--tile-audio-color-rgb), …)` (same as aws `hexToRgb`). */
function hexToRgbComma(hex: string): string {
  const h = hex.replace("#", "").trim()
  if (h.length !== 6) return "34, 197, 94"
  const r = Number.parseInt(h.slice(0, 2), 16)
  const g = Number.parseInt(h.slice(2, 4), 16)
  const b = Number.parseInt(h.slice(4, 6), 16)
  return `${r}, ${g}, ${b}`
}

function micPillBackground(ctaHex: string): string {
  const h = ctaHex.replace("#", "").trim()
  if (h.length !== 6) return "rgba(34, 197, 94, 0.88)"
  const r = Number.parseInt(h.slice(0, 2), 16)
  const g = Number.parseInt(h.slice(2, 4), 16)
  const b = Number.parseInt(h.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, 0.88)`
}

function NoVideoFallback({
  displayName,
  tileMessage,
}: {
  displayName: string
  tileMessage?: MeetingParticipantTileProps["tileMessage"]
}) {
  return (
    <div className="relative flex h-full w-full flex-col items-center justify-center gap-y-3 p-4 font-semibold">
      <div className="no-video-avatar-wrap relative mx-auto flex aspect-square h-1/2 max-h-20 min-h-0 w-full max-w-[5rem] items-center justify-center">
        {!tileMessage ? (
          <>
            <span className="no-video-audio-ring no-video-audio-ring-1" aria-hidden />
            <span className="no-video-audio-ring no-video-audio-ring-2" aria-hidden />
            <span className="no-video-audio-ring no-video-audio-ring-3" aria-hidden />
          </>
        ) : null}
        <div
          className={cn(
            "no-video-avatar relative z-[1] flex h-full w-full max-h-full items-center justify-center rounded-full text-lg font-semibold text-white",
            tileMessage?.variant === "error" ? "bg-zinc-500" : "bg-zinc-600"
          )}
        >
          {tileMessage?.variant === "permission" || tileMessage?.variant === "playback" ? (
            <VideoOff className="size-7 text-white" aria-hidden />
          ) : (
            initials(displayName)
          )}
        </div>
      </div>
      {tileMessage ? (
        <div className="flex w-full max-w-xs flex-col items-center gap-1 px-2 text-center" role="status">
          <p
            className={cn(
              "text-xs font-semibold leading-snug",
              tileMessage.variant === "error" ? "text-red-400" : "text-white"
            )}
          >
            {tileMessage.text}
          </p>
          {tileMessage.hint ? (
            <p
              className={cn(
                "text-[11px] font-normal leading-snug",
                tileMessage.variant === "error" ? "text-zinc-400" : "text-white/70"
              )}
            >
              {tileMessage.hint}
            </p>
          ) : null}
        </div>
      ) : displayName ? (
        <span className="w-full max-w-sm truncate text-center text-sm leading-4 text-white">
          {displayName}
        </span>
      ) : null}
    </div>
  )
}

/**
 * Participant tile: Meet-style audio rings + `active-audio` halo driven by
 * `analyzeMeetTileAudio` on the shell (aws `TileContainer` + `analyzeAudio` pattern).
 */
export function MeetingParticipantTile({
  id,
  displayName,
  isLocal,
  isVideoOn,
  isAudioMuted,
  audioActivityStream,
  ctaColor,
  className,
  videoSlot,
  videoFit = "cover",
  fill = false,
  tileMessage,
}: MeetingParticipantTileProps) {
  const shellRef = useRef<HTMLDivElement>(null)
  const label = isLocal ? `${displayName} (you)` : displayName
  const showNoVideo = !isVideoOn || Boolean(tileMessage)
  const cta = ctaColor ?? "#22c55e"
  const shellStyle = {
    ["--tile-audio-color" as string]: cta,
    ["--tile-audio-color-rgb" as string]: hexToRgbComma(cta)
  } as CSSProperties

  useEffect(() => {
    const el = shellRef.current
    if (!el || isAudioMuted || !audioActivityStream) return
    return analyzeMeetTileAudio(id, audioActivityStream, el, 30)
  }, [id, isAudioMuted, audioActivityStream])

  return (
    <div
      ref={shellRef}
      aria-label={`${label}${isAudioMuted ? ", mic muted" : ", mic on"}${isVideoOn ? ", camera on" : ", camera off"}${tileMessage ? `, ${tileMessage.text}` : ""}`}
      data-participant-id={id}
      style={shellStyle}
      className={cn(
        "active-audio-base relative flex min-h-0 min-w-0 overflow-hidden rounded-xl bg-zinc-900 shadow-md",
        className
      )}
    >
      <div className={cn("relative w-full", fill ? "h-full" : "aspect-video")}>
        {videoSlot ? (
          <>
            <div
              className={cn(
                "absolute inset-0 [&_video]:h-full [&_video]:w-full",
                videoFit === "contain"
                  ? "[&_video]:object-contain"
                  : "[&_video]:object-cover",
                showNoVideo && "pointer-events-none opacity-0"
              )}
            >
              {videoSlot}
            </div>
            {showNoVideo ? (
              <div
                className={cn(
                  "absolute inset-0 z-10 flex rounded-xl bg-zinc-900"
                )}
                aria-hidden={!tileMessage}
              >
                <NoVideoFallback displayName={displayName} tileMessage={tileMessage} />
              </div>
            ) : null}
          </>
        ) : showNoVideo ? (
          <div className="absolute inset-0 flex rounded-xl bg-zinc-900" aria-hidden={!tileMessage}>
            <NoVideoFallback displayName={displayName} tileMessage={tileMessage} />
          </div>
        ) : (
          <div
            className="absolute inset-0 bg-gradient-to-br from-zinc-700 via-zinc-800 to-zinc-900"
            aria-hidden
          >
            <div className="absolute inset-0 animate-pulse opacity-40 bg-gradient-to-tl from-primary-600/30 to-transparent" />
            <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-xs font-medium text-zinc-400">
              Camera (mock)
            </span>
          </div>
        )}

        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/70 to-transparent px-2 pb-2 pt-8">
          <div className="flex items-end justify-between gap-2">
            <p className="truncate text-left text-xs font-medium text-white drop-shadow">
              {label}
            </p>
            <span
              className={cn(
                "flex shrink-0 items-center justify-center rounded-md p-1.5",
                isAudioMuted ? "bg-black/50 text-zinc-300" : "text-white"
              )}
              style={isAudioMuted ? undefined : { backgroundColor: micPillBackground(cta) }}
              title={isAudioMuted ? "Mic off" : "Mic on"}
            >
              {isAudioMuted ? <MicOff className="size-3.5" /> : <Mic className="size-3.5" />}
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
