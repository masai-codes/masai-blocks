"use client"

import * as React from "react"

import {
  MeetingVideoGrid,
  type MeetingParticipantTileView,
} from "@/registry/components/meeting-room"

const BASE: MeetingParticipantTileView[] = [
  {
    id: "g-1",
    displayName: "You",
    isLocal: true,
    isVideoOn: true,
    isAudioMuted: false,
  },
  {
    id: "g-2",
    displayName: "Alex Kumar",
    isVideoOn: true,
    isAudioMuted: false,
  },
  {
    id: "g-3",
    displayName: "Sam Lee",
    isVideoOn: false,
    isAudioMuted: true,
  },
  {
    id: "g-4",
    displayName: "River Park",
    isVideoOn: true,
    isAudioMuted: false,
  },
]

export function MeetingVideoGridPlayground() {
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Static mock participants. With real IVS, each tile receives{" "}
        <code className="rounded bg-muted px-1">audioActivityStream</code> for Meet-style rings and
        halo (same pattern as aws-ivs-meet{" "}
        <code className="rounded bg-muted px-1">analyzeAudio</code>).
      </p>
      <div className="rounded-lg border border-muted-foreground/30 bg-zinc-100 p-3 dark:bg-zinc-950/60">
        <MeetingVideoGrid ctaColor="#6366f1" participants={BASE} />
      </div>
    </div>
  )
}
