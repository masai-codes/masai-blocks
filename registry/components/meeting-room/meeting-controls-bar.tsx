"use client"

import {
  Camera,
  CameraOff,
  Circle,
  Mic,
  MicOff,
  MonitorOff,
  MonitorUp,
  PhoneOff,
  Square
} from "lucide-react"

import { cn } from "@/lib/utils"

import type { MeetingControlsBarProps } from "./types"

const iconBtn =
  "inline-flex size-11 cursor-pointer items-center justify-center rounded-lg border border-zinc-300 bg-white text-zinc-800 transition-colors hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 disabled:pointer-events-none disabled:opacity-40 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"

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
  screenShareDisabled,
  recordingOn,
  onToggleRecording,
  recordingDisabled,
  recordingLoading,
  actions,
  className,
  style,
  buttonClassName,
}: MeetingControlsBarProps) {
  const btn = (...extra: (string | false | undefined)[]) => cn(iconBtn, buttonClassName, ...extra)

  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-center gap-3 rounded-xl border border-zinc-200 bg-white/95 p-3 shadow-sm dark:border-zinc-700 dark:bg-zinc-900/95",
        className,
      )}
      style={style}
      role="toolbar"
      aria-label="Meeting controls"
    >
      <button
        type="button"
        className={btn(
          micDisabled && "cursor-not-allowed opacity-40 hover:bg-white dark:hover:bg-zinc-800",
        )}
        aria-pressed={micOn}
        aria-disabled={micDisabled}
        aria-label={micOn ? "Mute microphone" : "Unmute microphone"}
        title={micDisabled ? "You are not allowed to use your microphone" : micOn ? "Mute" : "Unmute"}
        onClick={micDisabled ? undefined : onToggleMic}
      >
        {micOn ? <Mic className="size-5" /> : <MicOff className="size-5" />}
      </button>
      <button
        type="button"
        className={btn(
          cameraDisabled && "cursor-not-allowed opacity-40 hover:bg-white dark:hover:bg-zinc-800",
        )}
        aria-pressed={cameraOn}
        aria-disabled={cameraDisabled}
        aria-label={cameraOn ? "Turn camera off" : "Turn camera on"}
        title={cameraDisabled ? "You are not allowed to use your camera" : cameraOn ? "Camera off" : "Camera on"}
        onClick={cameraDisabled ? undefined : onToggleCamera}
      >
        {cameraOn ? <Camera className="size-5" /> : <CameraOff className="size-5" />}
      </button>
      {onToggleScreenShare ? (
        <button
          type="button"
          className={btn(
            screenShareDisabled && "cursor-not-allowed opacity-40 hover:bg-white dark:hover:bg-zinc-800",
            !screenShareDisabled && screenShareOn &&
              "border-primary-400 bg-primary-50 text-primary-700 dark:border-primary-500 dark:bg-primary-950/40 dark:text-primary-300",
          )}
          aria-pressed={screenShareOn}
          aria-disabled={screenShareDisabled}
          aria-label={screenShareOn ? "Stop sharing screen" : "Share screen"}
          title={
            screenShareDisabled
              ? "You are not allowed to share your screen"
              : screenShareOn
                ? "Stop sharing"
                : "Share screen"
          }
          onClick={screenShareDisabled ? undefined : onToggleScreenShare}
        >
          {screenShareOn || screenShareDisabled ? (
            <MonitorOff className="size-5" />
          ) : (
            <MonitorUp className="size-5" />
          )}
        </button>
      ) : null}
      {onToggleRecording ? (
        <button
          type="button"
          className={btn(
            (recordingDisabled || recordingLoading) &&
              "cursor-not-allowed opacity-40 hover:bg-white dark:hover:bg-zinc-800",
            !recordingDisabled &&
              !recordingLoading &&
              recordingOn &&
              "border-red-400 bg-red-50 text-red-700 dark:border-red-500 dark:bg-red-950/40 dark:text-red-300",
          )}
          aria-pressed={recordingOn}
          aria-disabled={recordingDisabled || recordingLoading}
          aria-label={recordingOn ? "Stop recording" : "Start recording"}
          title={
            recordingDisabled
              ? "You are not allowed to record this meeting"
              : recordingLoading
                ? "Updating recording…"
                : recordingOn
                  ? "Stop recording"
                  : "Start recording"
          }
          onClick={recordingDisabled || recordingLoading ? undefined : onToggleRecording}
        >
          {recordingOn ? (
            <Square className="size-5 fill-current" />
          ) : (
            <Circle className="size-5 fill-red-500 text-red-500" />
          )}
        </button>
      ) : null}
      {actions?.map((action) => (
        <button
          key={action.id}
          type="button"
          className={btn(
            "relative",
            action.active &&
              "border-primary-400 bg-primary-50 text-primary-700 dark:border-primary-500 dark:bg-primary-950/40 dark:text-primary-300",
          )}
          aria-pressed={action.active}
          aria-label={action.label}
          title={action.label}
          onClick={action.onClick}
          disabled={action.disabled}
        >
          {action.icon}
          {action.badge ? (
            <span className="absolute -right-1 -top-1 inline-flex min-w-4 items-center justify-center rounded-full bg-primary-600 px-1 text-[10px] font-semibold leading-4 text-white">
              {action.badge}
            </span>
          ) : null}
        </button>
      ))}
      <button
        type="button"
        className={btn(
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
