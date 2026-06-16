/**
 * Default IVS StageStrategy for the **user** participant group (camera + mic).
 *
 * Apps mint tokens with matching participant attributes; display / screen-share
 * flows can swap in a different strategy later without changing the shell UI.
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
  CAMERA_MAX_VIDEO_BITRATE_KBPS,
  MAX_FRAMERATE
} from "./media-quality"

export class MinimalUserStageStrategy implements StageStrategy {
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
    if (!this.mediaStream || !this.publishRequested) {
      return []
    }
    const out: LocalStageStream[] = []
    const audioTrack = this.mediaStream.getAudioTracks()[0]
    if (audioTrack) {
      const audioConfig: StageAudioConfiguration = {
        stereo: true,
        maxAudioBitrateKbps: AUDIO_MAX_BITRATE_KBPS
      }
      out.push(new LocalStageStream(audioTrack, audioConfig))
    }
    const videoTrack = this.mediaStream.getVideoTracks()[0]
    if (videoTrack) {
      const videoConfig: StageVideoConfiguration = {
        maxFramerate: MAX_FRAMERATE,
        maxVideoBitrateKbps: CAMERA_MAX_VIDEO_BITRATE_KBPS
      }
      out.push(new LocalStageStream(videoTrack, videoConfig))
    }
    return out
  }

  shouldPublishParticipant(participant: StageParticipantInfo): boolean {
    return participant.isLocal && this.publishRequested
  }

  shouldSubscribeToParticipant(participant: StageParticipantInfo): SubscribeType {
    if (participant.attributes.mediaType === "ppt") {
      return SubscribeType.NONE
    }
    // The display token shares the same stage ARN, so the screen-share
    // participant shows up here. Subscribing to both groups is what makes
    // receiving a screen share automatic (no separate receive connection).
    const group = participant.attributes.participantGroup
    if (group === "user" || group === "display") {
      return SubscribeType.AUDIO_VIDEO
    }
    return SubscribeType.NONE
  }
}
