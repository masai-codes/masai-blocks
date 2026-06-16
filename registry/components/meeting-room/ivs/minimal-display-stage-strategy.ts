/**
 * IVS StageStrategy for the **display** participant group (screen share).
 *
 * This is a *publish-only* connection: a second `Stage` opened with the display
 * token purely to broadcast the captured screen as its own participant. It does
 * not subscribe to anyone — every other participant already receives this screen
 * through their existing user-stage connection (same stage ARN).
 *
 * Mirrors `aws-ivs-meet` `StageStrategy`: `shouldPublishParticipant` is gated only
 * on publish intent (no `isLocal` check), and the screen video track is wrapped in
 * a `LocalStageStream` from `stageStreamsToPublish()`.
 */

import {
  LocalStageStream,
  type Stage,
  StageVideoConfiguration,
  SubscribeType,
  type StageParticipantInfo,
  type StageStrategy
} from "amazon-ivs-web-broadcast"

// IVS caps stage video bitrate at 2500 kbps; values above throw inside
// LocalStageStream and silently abort publishing. Match aws-ivs-meet's display caps.
const MAX_VIDEO_KBPS = 1800
const MAX_FRAMERATE = 24

export class MinimalDisplayStageStrategy implements StageStrategy {
  private stage: Stage | null = null

  private mediaStream: MediaStream | null = null

  private publishRequested = false

  attachStage(stage: Stage): void {
    this.stage = stage
  }

  publish(mediaStream: MediaStream): void {
    this.mediaStream = mediaStream
    this.publishRequested = true
    this.stage?.refreshStrategy()
  }

  unpublish(): void {
    this.publishRequested = false
    this.stage?.refreshStrategy()
  }

  stageStreamsToPublish(): LocalStageStream[] {
    if (!this.mediaStream || !this.publishRequested) return []
    const videoTrack = this.mediaStream.getVideoTracks()[0]
    if (!videoTrack) return []
    const videoConfig: StageVideoConfiguration = {
      maxFramerate: MAX_FRAMERATE,
      maxVideoBitrateKbps: MAX_VIDEO_KBPS
    }
    try {
      return [new LocalStageStream(videoTrack, videoConfig)]
    } catch (error) {
      // The SDK swallows throws from this method, so surface them ourselves —
      // otherwise the connection publishes nothing with no visible error.
      console.error("[MinimalDisplayStageStrategy] stageStreamsToPublish failed:", error)
      return []
    }
  }

  shouldPublishParticipant(_participant: StageParticipantInfo): boolean {
    return this.publishRequested
  }

  shouldSubscribeToParticipant(_participant: StageParticipantInfo): SubscribeType {
    // Publish-only: receiving is handled by the user-stage connection.
    return SubscribeType.NONE
  }
}
