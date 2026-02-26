/**
 * media-utils.js
 * ──────────────────────────────────────────────────────────────────────────────
 * Framework-independent module that manages the media pipeline:
 *   - Camera stream acquisition
 *   - MediaRecorder configuration and 15-second recording
 *   - Blob creation and local object URL
 *   - Upload to the Node.js backend
 *
 * Every frontend (Phaser, Three, Babylon) imports this same file so that
 * recording and persistence logic is NOT duplicated or framework-coupled.
 * ──────────────────────────────────────────────────────────────────────────────
 */

const BACKEND_URL = "https://localhost:3000";
const RECORDING_DURATION_MS = 15_000; // 15 seconds

/**
 * Possible application states (exported for UI binding).
 */
export const AppState = Object.freeze({
  IDLE: "idle",
  RECORDING: "recording",
  RECORDED: "recorded",   // recording finished, not yet saved
  SAVING: "saving",
  SAVED: "saved",
  ERROR: "error",
});

/**
 * Creates and returns a new MediaManager instance.
 * @param {(state: string, detail?: string) => void} onStateChange
 *        Callback invoked whenever the application state changes.
 *        `detail` carries an optional human-readable message.
 * @param {string} [frameworkName="recording"]
 *        Name prefix used in the uploaded filename (e.g. "phaser", "threejs", "babylon").
 * @returns {MediaManager}
 */
export function createMediaManager(onStateChange, frameworkName = "recording") {
  let state = AppState.IDLE;
  let stream = null;
  let recorder = null;
  let chunks = [];
  let videoBlob = null;
  let localVideoUrl = null;
  let uploadedUrl = null;
  let recordingTimer = null;
  let countdownInterval = null;

  // ── internal helpers ────────────────────────────────────────────────────
  function setState(newState, detail) {
    state = newState;
    onStateChange(state, detail);
  }

  function stopCountdown() {
    if (countdownInterval) {
      clearInterval(countdownInterval);
      countdownInterval = null;
    }
  }

  function cleanup() {
    stopCountdown();
    if (recordingTimer) {
      clearTimeout(recordingTimer);
      recordingTimer = null;
    }
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
    }
    recorder = null;
    chunks = [];
  }

  // ── public API ──────────────────────────────────────────────────────────
  return {
    /** Current state (read-only). */
    get state() {
      return state;
    },

    /** The local blob URL of the recorded video (available after save). */
    get videoUrl() {
      return localVideoUrl;
    },

    /** The camera MediaStream while recording (for live preview if needed). */
    get cameraStream() {
      return stream;
    },

    /**
     * Start recording from the user's camera.
     * Automatically stops after RECORDING_DURATION_MS.
     */
    async startRecording() {
      try {
        // Reset previous results
        videoBlob = null;
        localVideoUrl = null;
        uploadedUrl = null;
        chunks = [];

        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: true,
        });

        // Choose a supported MIME type
        const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
          ? "video/webm;codecs=vp9"
          : "video/webm";

        recorder = new MediaRecorder(stream, { mimeType });

        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) chunks.push(e.data);
        };

        recorder.onstop = () => {
          stopCountdown();
          videoBlob = new Blob(chunks, { type: mimeType });
          localVideoUrl = URL.createObjectURL(videoBlob);
          // Stop camera tracks
          if (stream) {
            stream.getTracks().forEach((t) => t.stop());
            stream = null;
          }
          setState(AppState.RECORDED, "Recording complete – ready to save.");
        };

        recorder.onerror = (e) => {
          cleanup();
          setState(AppState.ERROR, `Recording error: ${e.error?.message || "unknown"}`);
        };

        recorder.start(1000); // collect data every second

        // Countdown timer: 15 → 0
        let secondsLeft = 15;
        setState(AppState.RECORDING, `Recording… ${secondsLeft}s`);

        countdownInterval = setInterval(() => {
          secondsLeft--;
          if (secondsLeft > 0) {
            setState(AppState.RECORDING, `Recording… ${secondsLeft}s`);
          }
        }, 1000);

        // Auto-stop after 15 seconds
        recordingTimer = setTimeout(() => {
          stopCountdown();
          if (recorder && recorder.state === "recording") {
            recorder.stop();
          }
        }, RECORDING_DURATION_MS);
      } catch (err) {
        cleanup();
        if (err.name === "NotAllowedError") {
          setState(AppState.ERROR, "Camera permission denied.");
        } else if (err.name === "NotFoundError") {
          setState(AppState.ERROR, "No camera found on this device.");
        } else {
          setState(AppState.ERROR, `Camera error: ${err.message}`);
        }
      }
    },

    /**
     * Save the recorded video locally and upload it to the backend.
     */
    async save() {
      if (!videoBlob) {
        setState(AppState.ERROR, "Nothing to save – record first.");
        return;
      }

      setState(AppState.SAVING, "Saving…");

      try {
        const formData = new FormData();
        formData.append("video", videoBlob, `${frameworkName}-recording.webm`);

        const response = await fetch(`${BACKEND_URL}/upload`, {
          method: "POST",
          body: formData,
        });

        if (!response.ok) {
          const body = await response.json().catch(() => ({}));
          throw new Error(body.error || `Server responded with ${response.status}`);
        }

        const result = await response.json();
        uploadedUrl = `${BACKEND_URL}${result.url}`;
        setState(AppState.SAVED, "Video saved successfully.");
      } catch (err) {
        setState(AppState.ERROR, `Upload failed: ${err.message}`);
      }
    },

    /**
     * Returns the playback URL (local blob URL).
     * Only available after a successful save.
     */
    getPlaybackUrl() {
      return localVideoUrl;
    },

    /**
     * Reset to idle so the user can record again.
     */
    reset() {
      cleanup();
      videoBlob = null;
      if (localVideoUrl) {
        URL.revokeObjectURL(localVideoUrl);
        localVideoUrl = null;
      }
      uploadedUrl = null;
      setState(AppState.IDLE);
    },
  };
}
