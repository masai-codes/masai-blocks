/**
 * Central, tweakable quality settings for the IVS meeting block.
 *
 * Everything here is a plain constant so apps can fork/override in one place.
 * Defaults: **720p**, **24fps**, with IVS-safe publish bitrate caps.
 *
 * IVS hard limits to respect: stage video bitrate must be 50–2500 kbps and
 * framerate 1–30 fps (values outside throw inside `LocalStageStream`).
 */

/** Frame-rate ceiling shared by camera + screen (capture and publish). */
export const MAX_FRAMERATE = 24

/** Target capture resolution (720p) for camera and screen. */
export const MAX_VIDEO_WIDTH = 1280
export const MAX_VIDEO_HEIGHT = 720

/** Camera publish caps. 2500 kbps is the IVS stage ceiling. */
export const CAMERA_MAX_VIDEO_BITRATE_KBPS = 2500
export const AUDIO_MAX_BITRATE_KBPS = 128

/** Screen-share publish caps (a bit lower than camera to ease weak decoders). */
export const SCREEN_MAX_VIDEO_BITRATE_KBPS = 1800

/** Screen capture aims for a lower ideal fps (sharper static slides) but caps at MAX_FRAMERATE. */
export const SCREEN_IDEAL_FRAMERATE = 15

/** `getUserMedia` video constraints for the local camera (720p @ 24fps). */
export const CAMERA_VIDEO_CONSTRAINTS: MediaTrackConstraints = {
  width: { ideal: MAX_VIDEO_WIDTH, max: MAX_VIDEO_WIDTH },
  height: { ideal: MAX_VIDEO_HEIGHT, max: MAX_VIDEO_HEIGHT },
  frameRate: { ideal: MAX_FRAMERATE, max: MAX_FRAMERATE }
}

/** `getDisplayMedia` video constraints for screen share (720p, ≤24fps). */
export const SCREEN_VIDEO_CONSTRAINTS: MediaTrackConstraints = {
  width: { max: MAX_VIDEO_WIDTH },
  height: { max: MAX_VIDEO_HEIGHT },
  frameRate: { ideal: SCREEN_IDEAL_FRAMERATE, max: MAX_FRAMERATE }
}

/**
 * `getDisplayMedia` audio constraints for shared system/tab audio.
 *
 * Browser audio processing (echo cancel / noise suppression / AGC) mangles
 * media playback, so disable it — we want the raw tab/system output.
 * Audio is only granted when the user ticks "Share audio"; otherwise the
 * stream simply has no audio track.
 */
export const SCREEN_AUDIO_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: false
}
