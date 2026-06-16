"use client"

import { ShieldCheck, UserMinus, UserPlus, X } from "lucide-react"

import { cn } from "@/lib/utils"

import type { MeetingRole, MeetingRosterParticipant } from "./types"

export type MeetingParticipantsListProps = {
  participants: MeetingRosterParticipant[]
  /** Local participant's `userId` — marks "(you)" and hides self-actions. */
  localUserId?: string
  /** Show role actions (promote to host / demote to user) for other participants. */
  canManageRoles?: boolean
  onChangeParticipantRole?: (userId: string, role: MeetingRole) => void
  /** When provided, renders a close button in the panel header. */
  onClose?: () => void
  className?: string
}

/**
 * Participants sidebar: every participant (hosts + view-only users), with role
 * badges. Hosts get a "Make host" action for users. Roster data is owned by the
 * host app (IVS does not surface non-publishing participants).
 */
export function MeetingParticipantsList({
  participants,
  localUserId,
  canManageRoles,
  onChangeParticipantRole,
  onClose,
  className,
}: MeetingParticipantsListProps) {
  return (
    <aside
      className={cn(
        "flex h-full min-h-0 flex-col rounded-xl border border-zinc-200 bg-white/95 dark:border-zinc-700 dark:bg-zinc-900/95",
        className,
      )}
      aria-label="Participants"
    >
      <div className="flex shrink-0 items-center justify-between border-b border-zinc-200 px-3 py-2 dark:border-zinc-700">
        <span className="text-sm font-semibold text-zinc-700 dark:text-zinc-200">
          Participants ({participants.length})
        </span>
        {onClose ? (
          <button
            type="button"
            className="inline-flex size-7 items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            aria-label="Close participants"
            onClick={onClose}
          >
            <X className="size-4" />
          </button>
        ) : null}
      </div>

      <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2" role="list">
        {participants.map((p) => {
          const isHost = p.role === "host"
          const isSelf = p.userId === localUserId
          const canManage = Boolean(canManageRoles) && !isSelf
          return (
            <li
              key={p.userId}
              className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800"
            >
              <span className="min-w-0 flex-1 truncate text-sm text-zinc-800 dark:text-zinc-100">
                {p.displayName}
                {isSelf ? " (you)" : ""}
              </span>
              <span
                className={cn(
                  "inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium",
                  isHost
                    ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                    : "bg-zinc-200 text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300",
                )}
              >
                {isHost ? <ShieldCheck className="size-3" /> : null}
                {p.role}
              </span>
              {canManage ? (
                <button
                  type="button"
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-zinc-300 bg-white px-1.5 py-0.5 text-[11px] font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                  title={isHost ? `Make ${p.displayName} a user` : `Make ${p.displayName} a host`}
                  onClick={() =>
                    onChangeParticipantRole?.(p.userId, isHost ? "user" : "host")
                  }
                >
                  {isHost ? (
                    <>
                      <UserMinus className="size-3" />
                      Make user
                    </>
                  ) : (
                    <>
                      <UserPlus className="size-3" />
                      Make host
                    </>
                  )}
                </button>
              ) : null}
            </li>
          )
        })}
      </ul>
    </aside>
  )
}
