# Meeting room (`IvsMeetingLive`)

Amazon IVS Real-Time stage UI for host apps. The block owns **media** (join, publish mic/camera/screen, tiles, layout, core toolbar). Your app owns **product chrome** (participants list, chat, polls) via `footerActions` and layout beside this component.

## Quick start

```tsx
import {
  IvsMeetingLive,
  type MeetingFooterAction
} from "@/registry/components/meeting-room"

<IvsMeetingLive
  className="min-h-0 flex-1"
  session={{
    token,                 // CreateParticipantToken JWT
    displayToken,          // optional — enables screen share
    participantId: "user-123",
    displayName: "Ada",
    meetingId: "meet-abc"
  }}
  capabilities={{
    role: "host",          // or "user"
    // permissions: { canPublishMic: true }  // optional overrides
  }}
  media={{
    autoPublishOnJoin: false,
    hideLocalParticipant: false
  }}
  appearance={{
    backgroundColor: "#000",
    ctaColor: "#0ea5e9",
    footerClassName: "border-zinc-800 bg-zinc-900"
  }}
  footerActions={actions}  // app-owned buttons
  recording={recording}    // optional composition toggle
  onLeave={() => { /* navigate away */ }}
/>
```

Put the component in a **sized** parent (`h-dvh`, flex `flex-1 min-h-0`, etc.). See also [external-apps-styling.md](../../../docs/external-apps-styling.md).

---

## Props overview

| Prop | Required | Purpose |
|------|----------|---------|
| `session` | yes | Tokens + identity |
| `capabilities` | no | Role + publish permission overrides (default: subscribe-only `user`) |
| `media` | no | Auto-publish / hide local tile |
| `appearance` | no | Colors and classNames |
| `footerActions` | no | Extra toolbar buttons owned by the host app |
| `recording` | no | Record toggle; app calls AWS Start/Stop Composition |
| `onLeave` | yes | Leave handler after local teardown |
| `className` | no | Root wrapper sizing / layout classes |

---

## `session` — `IvsMeetingSession`

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `token` | `string` | yes | Participant JWT (`CreateParticipantToken`) |
| `displayToken` | `string` | no | Second JWT for screen share. If omitted, screen-share control stays disabled |
| `participantId` | `string` | yes | Stable app id for the local participant |
| `displayName` | `string` | yes | Label on the local tile / stage attributes |
| `meetingId` | `string` | yes | Meeting / stage correlation id |

When `token` changes (e.g. promote/demote remint), the block leaves and rejoins in place.

---

## `capabilities` — `IvsMeetingCapabilities`

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `role` | `"host" \| "user"` | `"user"` | Baseline permission matrix |
| `permissions` | `Partial<MeetingPermissions>` | — | Overrides any flag without changing role |

### Default matrix (`MEETING_ROLE_PERMISSIONS`)

| | `host` | `user` |
|--|--------|--------|
| `canPublishMic` | ✓ | ✗ |
| `canPublishCamera` | ✓ | ✗ |
| `canShareScreen` | ✓ | ✗ |
| `canRecord` | ✓ | ✗ |

**Promote a student without making them a layout host:**

```tsx
capabilities={{
  role: "user",
  permissions: {
    canPublishMic: true,
    canPublishCamera: true,
    canShareScreen: true,
    canRecord: false
  }
}}
```

Use stage attribute `role: "host"` only for real meeting admins (pinned layout). Publish ability is controlled by token capabilities + this matrix.

---

## `media` — `IvsMeetingMediaOptions`

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `hideLocalParticipant` | `boolean` | `false` | Hide local tile (listen-only UX) |
| `autoPublishOnJoin` | `boolean` | `true` | If `false`, user turns on mic/camera via toolbar after join |

---

## `appearance` — `IvsMeetingLiveAppearance`

All optional.

| Field | Description |
|-------|-------------|
| `backgroundColor` | Stage / room background CSS color |
| `roomClassName` | Extra classes on inner `MeetingRoom` |
| `videoClassName` | Extra classes on `<video>` elements |
| `stageClassName` | Extra classes on stage / grid container |
| `ctaColor` | Hex for speaking rings / audio halo (default `#22c55e`) |
| `footerClassName` | Controls bar classes |
| `footerBackgroundColor` | Controls bar background color |
| `footerStyle` | Inline styles on the controls bar |
| `footerButtonClassName` | Classes on each toolbar icon button |

---

## `footerActions` — product extensions

**Do not** add participants/chat/polls as first-class props on this block. Pass toolbar entries; render panels in the host app.

```tsx
const footerActions: MeetingFooterAction[] = [
  {
    id: "participants",
    label: "Participants",
    icon: <Users className="size-5" />,
    active: panelOpen,
    badge: count,
    onClick: () => setPanelOpen((v) => !v),
    disabled: false
  }
]
```

| Field | Type | Description |
|-------|------|-------------|
| `id` | `string` | Stable React key |
| `label` | `string` | Tooltip + accessible name |
| `icon` | `ReactNode` | Optional icon |
| `onClick` | `() => void` | App owns the behaviour |
| `active` | `boolean` | Pressed styling |
| `disabled` | `boolean` | Disable the button |
| `badge` | `number \| string` | Optional count / label |

---

## `recording` — `MeetingRecording`

Omit entirely if the user cannot record. When set and `capabilities` allow `canRecord`, a record button appears.

| Field | Type | Description |
|-------|------|-------------|
| `isRecording` | `boolean` | Active composition |
| `isLoading` | `boolean` | In-flight start/stop |
| `disabled` | `boolean` | Force-disable |
| `onToggle` | `() => void \| Promise<void>` | App calls your composition API |

---

## What this block does **not** own

- Auth / JWT minting (your API)
- Participants roster UI / Allow–Revoke
- Chat, polls, quizzes, hand raise
- Meeting lifecycle (create/end meeting)

Those stay in the host app next to `IvsMeetingLive`.

---

## Related exports

```ts
import {
  IvsMeetingLive,
  resolveMeetingPermissions,
  MEETING_ROLE_PERMISSIONS,
  type IvsMeetingLiveProps,
  type IvsMeetingSession,
  type IvsMeetingCapabilities,
  type IvsMeetingMediaOptions,
  type IvsMeetingLiveAppearance,
  type MeetingFooterAction,
  type MeetingRecording,
  type MeetingPermissions,
  type MeetingRole
} from "@/registry/components/meeting-room"
```
