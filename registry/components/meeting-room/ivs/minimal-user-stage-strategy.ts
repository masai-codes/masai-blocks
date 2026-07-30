/**
 * Default IVS StageStrategy for the **user** participant group (camera + mic).
 *
 * Apps mint tokens with matching participant attributes; display / screen-share
 * flows can swap in a different strategy later without changing the shell UI.
 *
 * Important IVS rules we follow here:
 * - Reuse the same `LocalStageStream` instances across `refreshStrategy()` so
 *   `setMuted()` state is not reset (see IVS publish/subscribe docs).
 * - Subscribe `AUDIO_ONLY` while a remote's `videoStopped` is true so audio-only
 *   publishers are heard; upgrade to `AUDIO_VIDEO` when they send live video.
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

  private audioStageStream: LocalStageStream | null = null

  private videoStageStream: LocalStageStream | null = null

  private audioTrackId: string | null = null

  private videoTrackId: string | null = null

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
    this.audioStageStream = null
    this.videoStageStream = null
    this.audioTrackId = null
    this.videoTrackId = null
    this.stage?.refreshStrategy()
  }

  stageStreamsToPublish(): LocalStageStream[] {
    if (!this.mediaStream || !this.publishRequested) {
      return []
    }
    const out: LocalStageStream[] = []
    const audioTrack = this.mediaStream.getAudioTracks()[0]
    if (audioTrack) {
      if (!this.audioStageStream || this.audioTrackId !== audioTrack.id) {
        const audioConfig: StageAudioConfiguration = {
          stereo: true,
          maxAudioBitrateKbps: AUDIO_MAX_BITRATE_KBPS
        }
        this.audioStageStream = new LocalStageStream(audioTrack, audioConfig)
        this.audioTrackId = audioTrack.id
      }
      out.push(this.audioStageStream)
    } else {
      this.audioStageStream = null
      this.audioTrackId = null
    }

    const videoTrack = this.mediaStream.getVideoTracks()[0]
    if (videoTrack) {
      if (!this.videoStageStream || this.videoTrackId !== videoTrack.id) {
        const videoConfig: StageVideoConfiguration = {
          maxFramerate: MAX_FRAMERATE,
          maxVideoBitrateKbps: CAMERA_MAX_VIDEO_BITRATE_KBPS
        }
        this.videoStageStream = new LocalStageStream(videoTrack, videoConfig)
        this.videoTrackId = videoTrack.id
      }
      out.push(this.videoStageStream)
    } else {
      this.videoStageStream = null
      this.videoTrackId = null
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
    if (group === "display") {
      return SubscribeType.AUDIO_VIDEO
    }
    if (group === "user") {
      // Audio-only publishers (mic on, camera off) leave remotes silent if we
      // always request AUDIO_VIDEO. Match IVS participant metadata instead.
      return participant.videoStopped
        ? SubscribeType.AUDIO_ONLY
        : SubscribeType.AUDIO_VIDEO
    }
    return SubscribeType.NONE
  }
}
