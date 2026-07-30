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
  StageAudioConfiguration,
  StageVideoConfiguration,
  SubscribeType,
  type StageParticipantInfo,
  type StageStrategy
} from "amazon-ivs-web-broadcast"

import {
  AUDIO_MAX_BITRATE_KBPS,
  MAX_FRAMERATE,
  SCREEN_MAX_VIDEO_BITRATE_KBPS
} from "./media-quality"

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
      maxVideoBitrateKbps: SCREEN_MAX_VIDEO_BITRATE_KBPS
    }
    const streams: LocalStageStream[] = []
    try {
      streams.push(new LocalStageStream(videoTrack, videoConfig))
    } catch (error) {
      // The SDK swallows throws from this method, so surface them ourselves —
      // otherwise the connection publishes nothing with no visible error.
      console.error("[MinimalDisplayStageStrategy] video publish failed:", error)
      return []
    }
    // Shared system/tab audio, when the user ticked "Share audio". Publishing it
    // is best-effort: a bad audio track must not take the screen video down.
    const audioTrack = this.mediaStream.getAudioTracks()[0]
    if (audioTrack) {
      const audioConfig: StageAudioConfiguration = {
        stereo: true,
        maxAudioBitrateKbps: AUDIO_MAX_BITRATE_KBPS
      }
      try {
        streams.push(new LocalStageStream(audioTrack, audioConfig))
      } catch (error) {
        console.error("[MinimalDisplayStageStrategy] audio publish failed:", error)
      }
    }
    return streams
  }

  shouldPublishParticipant(_participant: StageParticipantInfo): boolean {
    return this.publishRequested
  }

  shouldSubscribeToParticipant(_participant: StageParticipantInfo): SubscribeType {
    // Publish-only: receiving is handled by the user-stage connection.
    return SubscribeType.NONE
  }
}
