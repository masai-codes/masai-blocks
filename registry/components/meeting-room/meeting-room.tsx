"use client"

import { cn } from "@/lib/utils"

import type { MeetingRoomProps } from "./types"

export function MeetingRoom({
  className,
  style,
  session,
  localParticipant,
  children,
}: MeetingRoomProps) {
  return (
    <section
      aria-label={`Meeting ${session.meetingId}`}
      className={cn("flex min-h-0 min-w-0 flex-1 flex-col", className)}
      style={style}
      data-meeting-id={session.meetingId}
      data-room-id={session.roomId}
      data-local-participant-id={localParticipant.id}
    >
      {children}
    </section>
  )
}
