"use client"

import { cn } from "@/lib/utils"

import { MeetingParticipantTile } from "./meeting-participant-tile"
import type { MeetingVideoGridProps } from "./types"

export function MeetingVideoGrid({
  participants,
  className,
  renderVideoSlot,
  ctaColor,
}: MeetingVideoGridProps) {
  return (
    <div
      className={cn(
        // Top-aligned responsive grid — tiles keep their natural 16:9 height
        // (no auto-rows-fr, which stretched rows to fill the viewport on mobile).
        "grid min-h-0 w-full content-start auto-rows-auto grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3",
        className,
      )}
      role="list"
      aria-label="Meeting participants"
    >
      {participants.map((p) => (
        <div key={p.id} className="min-w-0" role="listitem">
          <MeetingParticipantTile
            {...p}
            ctaColor={ctaColor}
            videoSlot={renderVideoSlot?.(p.id)}
          />
        </div>
      ))}
    </div>
  )
}
