"use client"

import * as React from "react"

import { MeetingParticipantTile } from "@/registry/components/meeting-room"

export function MeetingParticipantTilePlayground() {
  const [isVideoOn, setIsVideoOn] = React.useState(true)
  const [isAudioMuted, setIsAudioMuted] = React.useState(false)
  const [isLocal, setIsLocal] = React.useState(false)

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Speaking rings and tile halo come from Web Audio when you pass a real{" "}
        <code className="rounded bg-muted px-1">audioActivityStream</code> (see IVS live shell).
      </p>
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={isVideoOn}
            onChange={(e) => setIsVideoOn(e.target.checked)}
          />
          Video on
        </label>
        <label className="flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={isAudioMuted}
            onChange={(e) => setIsAudioMuted(e.target.checked)}
          />
          Mic muted
        </label>
        <label className="flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={isLocal}
            onChange={(e) => setIsLocal(e.target.checked)}
          />
          Local (you)
        </label>
      </div>
      <div className="max-w-md rounded-lg border border-muted-foreground/30 bg-zinc-950/5 p-3 dark:bg-zinc-950/40">
        <MeetingParticipantTile
          id="demo"
          displayName="Jamie Chen"
          isLocal={isLocal}
          isVideoOn={isVideoOn}
          isAudioMuted={isAudioMuted}
          ctaColor="#6366f1"
        />
      </div>
    </div>
  )
}
