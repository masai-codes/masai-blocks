"use client"

import * as React from "react"

import { MeetingControlsBar } from "@/registry/components/meeting-room"

export function MeetingControlsBarPlayground() {
  const [micOn, setMicOn] = React.useState(true)
  const [cameraOn, setCameraOn] = React.useState(true)

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Toolbar only — mic/camera/leave. Host wires the same callbacks to your SDK.
      </p>
      <div className="max-w-lg rounded-lg border border-muted-foreground/30 bg-muted/20 p-6">
        <MeetingControlsBar
          micOn={micOn}
          cameraOn={cameraOn}
          onToggleMic={() => setMicOn((v) => !v)}
          onToggleCamera={() => setCameraOn((v) => !v)}
          onLeave={() => window.alert("onLeave — tear down session here.")}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        State: mic {micOn ? "on" : "off"}, camera {cameraOn ? "on" : "off"}
      </p>
    </div>
  )
}
