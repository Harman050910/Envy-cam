// Robust real-camera acquisition.
//
// Why this exists:
// The old code asked for `{ video: ..., audio: true }` in one request. If a
// device had a camera but no microphone (very common on desktops), the whole
// request failed with NotFoundError and the app silently fell back to the
// synthetic canvas feed. Requesting video first and adding the mic separately
// fixes that, and the retry ladder handles over-constrained / busy cameras.

const CAMERA_ATTEMPTS = [
  { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false },
  { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
  { video: { facingMode: { ideal: 'environment' } }, audio: false },
  { video: true, audio: false },
]

function isPermissionError(e) {
  return !!e && (
    e.name === 'NotAllowedError' ||
    e.name === 'SecurityError' ||
    e.name === 'PermissionDeniedError' ||
    e.name === 'NotSupportedError'
  )
}

export function friendlyCameraError(e) {
  const name = (e && e.name) || 'Error'
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      return 'Camera permission was denied. Allow camera access when prompted and check Settings → Privacy → Camera (allow desktop apps).'
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return 'No camera was found on this device. Plug in a webcam or run the Camera app on a phone that has one.'
    case 'NotReadableError':
    case 'TrackStartError':
      return 'The camera is busy or blocked by another app, antivirus, or the OS privacy settings. Close other camera apps and retry.'
    case 'OverconstrainedError':
      return 'The camera does not support the requested resolution. Retrying with default settings usually works.'
    case 'SecurityError':
      return 'Camera access is blocked for this origin. Open the app through http://localhost or the installed desktop app — not file:// in a browser.'
    case 'NotSupportedError':
      return 'This browser does not expose camera APIs. Use Chrome, Edge, Firefox, Safari, or the installed Envy Camera app.'
    case 'AbortError':
      return 'The camera could not start. Unplug/replug it or restart the app, then retry.'
    default:
      return `Could not open the camera (${name}${e && e.message ? ': ' + e.message : ''}). Retry or use the demo feed.`
  }
}

export function cameraApiAvailable() {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function'
}

/**
 * Open the real camera. Always returns a stream containing at least one video
 * track, or throws the last underlying error.
 *
 * Audio is attached separately and best-effort: a missing/denied microphone
 * never prevents video recording.
 */
export async function getCameraStream({ withAudio = true } = {}) {
  const md = navigator.mediaDevices
  if (!md || typeof md.getUserMedia !== 'function') {
    const err = new Error('navigator.mediaDevices.getUserMedia is unavailable')
    err.name = 'NotSupportedError'
    throw err
  }

  let stream = null
  let lastErr = null

  for (const constraints of CAMERA_ATTEMPTS) {
    try {
      stream = await md.getUserMedia(constraints)
      break
    } catch (e) {
      lastErr = e
      // A denied permission or insecure origin will not recover by changing
      // constraints, so surface it immediately instead of retrying blind.
      if (isPermissionError(e)) throw e
    }
  }

  // Some systems only expose a usable camera when selected explicitly by id.
  if (!stream) {
    try {
      const devices = await md.enumerateDevices()
      const cams = devices.filter(d => d.kind === 'videoinput' && d.deviceId)
      for (const cam of cams) {
        try {
          stream = await md.getUserMedia({ video: { deviceId: { exact: cam.deviceId } }, audio: false })
          break
        } catch (e) {
          lastErr = e
          if (isPermissionError(e)) throw e
        }
      }
    } catch {}
  }

  if (!stream) throw lastErr || new Error('No camera available')

  stream._envySource = 'camera'
  stream._envyHasAudio = false
  stream._envyLabel = stream.getVideoTracks()[0]?.label || 'camera'

  if (withAudio) {
    try {
      const mic = await md.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
      const track = mic.getAudioTracks()[0]
      if (track) {
        stream.addTrack(track)
        stream._envyMicStream = mic // keep a reference so the track stays alive
        stream._envyHasAudio = true
      } else {
        try { mic.getTracks().forEach(t => t.stop()) } catch {}
      }
    } catch {
      // No microphone / mic denied is fine: record video only.
      stream._envyHasAudio = false
    }
  }

  return { stream, hasAudio: stream._envyHasAudio, label: stream._envyLabel }
}
