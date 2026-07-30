"use client"

import * as React from "react"

import {
  MeetingControlsBar,
  MeetingRoom,
  MeetingVideoGrid,
  type MeetingParticipantTileView,
} from "@/registry/components/meeting-room"

export function MeetingRoomPlayground() {
  const [micOn, setMicOn] = React.useState(true)
  const [cameraOn, setCameraOn] = React.useState(true)

  const participants = React.useMemo((): MeetingParticipantTileView[] => {
    return [
      {
        id: "u-1",
        displayName: "You",
        isLocal: true,
        isVideoOn: cameraOn,
        isAudioMuted: !micOn,
      },
      {
        id: "p-2",
        displayName: "Alex Kumar",
        isVideoOn: true,
        isAudioMuted: false,
      },
      {
        id: "p-3",
        displayName: "Sam Lee",
        isVideoOn: false,
        isAudioMuted: true,
      },
    ]
  }, [micOn, cameraOn])

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Mock room: mic, camera, leave. Active-speaker visuals use Web Audio on{" "}
        <code className="rounded bg-muted px-1">audioActivityStream</code> in the IVS shell; this
        grid has no real streams.
      </p>
      <div className="overflow-hidden rounded-xl border border-muted-foreground/30 bg-zinc-100 dark:bg-zinc-950">
        <MeetingRoom
          session={{ meetingId: "demo-meeting", roomId: "main" }}
          localParticipant={{ id: "u-1", displayName: "You" }}
          className="min-h-[420px] max-h-[min(72vh,640px)]"
        >
          <div className="flex min-h-0 flex-1 flex-col gap-3 p-3">
            <div className="min-h-0 flex-1 overflow-y-auto">
              <MeetingVideoGrid ctaColor="#6366f1" participants={participants} />
            </div>
            <MeetingControlsBar
              micOn={micOn}
              cameraOn={cameraOn}
              onToggleMic={() => setMicOn((v) => !v)}
              onToggleCamera={() => setCameraOn((v) => !v)}
              onLeave={() => {
                window.alert("Leave — hook your host router / SDK teardown here.")
              }}
            />
          </div>
        </MeetingRoom>
      </div>
    </div>
  )
}
