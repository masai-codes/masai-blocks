"use client"

import {
  Camera,
  CameraOff,
  Mic,
  MicOff,
  MonitorOff,
  MonitorUp,
  PhoneOff,
  Users
} from "lucide-react"

import { cn } from "@/lib/utils"

import type { MeetingControlsBarProps } from "./types"

const iconBtn =
  "inline-flex size-11 items-center justify-center rounded-lg border border-zinc-300 bg-white text-zinc-800 transition-colors hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 disabled:pointer-events-none disabled:opacity-40 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"

export function MeetingControlsBar({
  micOn,
  cameraOn,
  onToggleMic,
  onToggleCamera,
  onLeave,
  micDisabled,
  cameraDisabled,
  screenShareOn,
  onToggleScreenShare,
  participantsOpen,
  onToggleParticipants,
  participantsCount,
  className,
}: MeetingControlsBarProps) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-center gap-3 rounded-xl border border-zinc-200 bg-white/95 p-3 shadow-sm dark:border-zinc-700 dark:bg-zinc-900/95",
        className,
      )}
      role="toolbar"
      aria-label="Meeting controls"
    >
      <button
        type="button"
        className={iconBtn}
        aria-pressed={micOn}
        aria-label={micOn ? "Mute microphone" : "Unmute microphone"}
        title={micDisabled ? "Microphone not allowed" : micOn ? "Mute" : "Unmute"}
        onClick={onToggleMic}
        disabled={micDisabled}
      >
        {micOn ? <Mic className="size-5" /> : <MicOff className="size-5" />}
      </button>
      <button
        type="button"
        className={iconBtn}
        aria-pressed={cameraOn}
        aria-label={cameraOn ? "Turn camera off" : "Turn camera on"}
        title={cameraDisabled ? "Camera not allowed" : cameraOn ? "Camera off" : "Camera on"}
        onClick={onToggleCamera}
        disabled={cameraDisabled}
      >
        {cameraOn ? <Camera className="size-5" /> : <CameraOff className="size-5" />}
      </button>
      {onToggleScreenShare ? (
        <button
          type="button"
          className={cn(
            iconBtn,
            screenShareOn &&
              "border-primary-400 bg-primary-50 text-primary-700 dark:border-primary-500 dark:bg-primary-950/40 dark:text-primary-300",
          )}
          aria-pressed={screenShareOn}
          aria-label={screenShareOn ? "Stop sharing screen" : "Share screen"}
          title={screenShareOn ? "Stop sharing" : "Share screen"}
          onClick={onToggleScreenShare}
        >
          {screenShareOn ? (
            <MonitorOff className="size-5" />
          ) : (
            <MonitorUp className="size-5" />
          )}
        </button>
      ) : null}
      {onToggleParticipants ? (
        <button
          type="button"
          className={cn(
            iconBtn,
            "relative",
            participantsOpen &&
              "border-primary-400 bg-primary-50 text-primary-700 dark:border-primary-500 dark:bg-primary-950/40 dark:text-primary-300",
          )}
          aria-pressed={participantsOpen}
          aria-label={participantsOpen ? "Hide participants" : "Show participants"}
          title="Participants"
          onClick={onToggleParticipants}
        >
          <Users className="size-5" />
          {participantsCount ? (
            <span className="absolute -right-1 -top-1 inline-flex min-w-4 items-center justify-center rounded-full bg-primary-600 px-1 text-[10px] font-semibold leading-4 text-white">
              {participantsCount}
            </span>
          ) : null}
        </button>
      ) : null}
      <button
        type="button"
        className={cn(
          iconBtn,
          "border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/50",
        )}
        aria-label="Leave meeting"
        title="Leave"
        onClick={onLeave}
      >
        <PhoneOff className="size-5" />
      </button>
    </div>
  )
}
