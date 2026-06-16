import type { ReactNode } from "react"

/**
 * Host apps own auth, tokens, and real media streams; these types are UI-facing view models + session keys.
 * Prefer adding optional fields over breaking required props.
 */

export type MeetingSessionConfig = {
  meetingId: string
  roomId: string
}

/**
 * Coarse-grained role. Apps map their own auth roles onto these.
 * Add roles here (e.g. "presenter", "moderator") and extend
 * `MEETING_ROLE_PERMISSIONS` to widen the matrix.
 */
export type MeetingRole = "host" | "user"

/**
 * Fine-grained capabilities. Roles resolve to a default set; apps can override
 * any single capability per participant without inventing a new role. This is the
 * surface a host app configures (and, later, what a host could toggle at runtime).
 */
export type MeetingPermissions = {
  canPublishMic: boolean
  canPublishCamera: boolean
  canShareScreen: boolean
}

export const MEETING_ROLE_PERMISSIONS: Record<MeetingRole, MeetingPermissions> = {
  host: { canPublishMic: true, canPublishCamera: true, canShareScreen: true },
  user: { canPublishMic: false, canPublishCamera: false, canShareScreen: false }
}

/** Resolve effective permissions from a role plus optional per-capability overrides. */
export function resolveMeetingPermissions(
  role: MeetingRole = "user",
  overrides?: Partial<MeetingPermissions>
): MeetingPermissions {
  return { ...MEETING_ROLE_PERMISSIONS[role], ...overrides }
}

export type MeetingParticipantIdentity = {
  id: string
  displayName: string
}

export type MeetingRoomProps = {
  className?: string
  session: MeetingSessionConfig
  localParticipant: MeetingParticipantIdentity
  children?: ReactNode
}

/** One participant in the video grid (driven by host state / SDK hooks). */
export type MeetingParticipantTileView = {
  id: string
  displayName: string
  isLocal?: boolean
  isVideoOn: boolean
  isAudioMuted: boolean
  /** Screen-share tile (display participant) — rendered large in the presenter layout. */
  isScreenShare?: boolean
  /**
   * Composite stream for Web Audio analysis (same tracks as the tile `<video>`).
   * When set and mic is not muted, the tile runs Meet-style `analyzeMeetTileAudio` on the shell element.
   */
  audioActivityStream?: MediaStream | null
}

export type MeetingParticipantTileProps = MeetingParticipantTileView & {
  className?: string
  /** When provided, rendered as the main media layer (e.g. `<video playsInline />`). */
  videoSlot?: ReactNode
  /** Host CTA hex (e.g. `#ea580c`) — maps to `--tile-audio-color` / rings / speaking halo. */
  ctaColor?: string
  /**
   * How the video fills its box. `cover` (default) crops to fill — good for
   * camera tiles. `contain` shows the whole frame (letterboxed) — use for
   * screen share so nothing is cropped.
   */
  videoFit?: "cover" | "contain"
  /**
   * Drop the fixed 16:9 frame and let the tile fill its parent's height.
   * Pair with `videoFit="contain"` for a full-bleed screen-share pane.
   */
  fill?: boolean
}

export type MeetingVideoGridProps = {
  participants: MeetingParticipantTileView[]
  className?: string
  /** Optional per-participant video layer; otherwise placeholder reflects `isVideoOn`. */
  renderVideoSlot?: (id: string) => ReactNode
  /** Host CTA color for tile audio visuals (passed to each tile). */
  ctaColor?: string
}

/**
 * A host-app-defined footer button (participants, chat, raise hand, …). The
 * meeting block stays "dumb": it renders the button and calls `onClick`; the app
 * owns whatever it triggers (a sidebar, modal, drawer — its choice).
 */
export type MeetingFooterAction = {
  /** Stable React key + identifies which action fired. */
  id: string
  /** Tooltip + accessible label. */
  label: string
  /** Icon node, e.g. `<Users className="size-5" />`. */
  icon?: ReactNode
  /** Click handler — the app does whatever it wants. */
  onClick: () => void
  /** Pressed/active styling (e.g. the app's panel is open). */
  active?: boolean
  disabled?: boolean
  /** Optional badge, e.g. a participant count. */
  badge?: number | string
}

export type MeetingControlsBarProps = {
  micOn: boolean
  cameraOn: boolean
  onToggleMic: () => void
  onToggleCamera: () => void
  onLeave: () => void
  /** Disable the mic toggle (e.g. role without `canPublishMic`). */
  micDisabled?: boolean
  /** Disable the camera toggle (e.g. role without `canPublishCamera`). */
  cameraDisabled?: boolean
  /** Whether the local participant is currently sharing their screen. */
  screenShareOn?: boolean
  /** When provided, renders a screen-share toggle button. */
  onToggleScreenShare?: () => void
  /** Disable the screen-share toggle (e.g. role without `canShareScreen`). */
  screenShareDisabled?: boolean
  /** Host-app-defined extra buttons, rendered before the Leave button. */
  actions?: MeetingFooterAction[]
  className?: string
}
