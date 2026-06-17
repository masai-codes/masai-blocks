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
        "grid min-h-0 w-full auto-rows-fr grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3",
        className,
      )}
      role="list"
      aria-label="Meeting participants"
    >
      {participants.map((p) => (
        <div key={p.id} className="h-full min-h-0 min-w-0" role="listitem">
          <MeetingParticipantTile
            {...p}
            ctaColor={ctaColor}
            videoSlot={renderVideoSlot?.(p.id)}
            fill
            className="h-full"
          />
        </div>
      ))}
    </div>
  )
}
