/**
 * Phaser implementation of the camera-recording demonstrator.
 *
 * Rendering block (framework-dependent):
 *   - Phaser scene with interactive buttons and status text.
 *   - Live camera preview rendered to a Phaser texture during recording.
 *
 * Media block & Persistence block:
 *   - Delegated entirely to the shared media-utils module.
 */

import { createMediaManager, AppState } from "./media-utils.js";

// ── Loading time measurement ─────────────────────────────────────────────────
const loadStartTime = performance.now();

// ── Android TV Metrics Collection ────────────────────────────────────────────
const androidTVMetrics = {
  fpsHistory: [],
  loadTime: 0,
  memoryStart: null,
  memoryEnd: null,

  getMemory() {
    if (performance.memory) {
      return {
        usedHeap: (performance.memory.usedJSHeapSize / 1048576).toFixed(2),
        totalHeap: (performance.memory.totalJSHeapSize / 1048576).toFixed(2)
      };
    }
    return { usedHeap: 'N/A', totalHeap: 'N/A' };
  },

  showSummary() {
    const avgFPS = this.fpsHistory.length > 0
      ? Math.round(this.fpsHistory.reduce((a, b) => a + b, 0) / this.fpsHistory.length)
      : 0;
    const minFPS = this.fpsHistory.length > 0 ? Math.min(...this.fpsHistory) : 0;
    const maxFPS = this.fpsHistory.length > 0 ? Math.max(...this.fpsHistory) : 0;
    const mem = this.getMemory();

    console.log('=== ANDROID TV METRICS (15s) ===');
    console.log('Framework: Phaser.js');
    console.log('Load Time:', this.loadTime + 'ms');
    console.log('Avg FPS:', avgFPS);
    console.log('Min FPS:', minFPS);
    console.log('Max FPS:', maxFPS);
    console.log('Memory (current):', mem.usedHeap + ' MB');

    // On-screen overlay for Android TV (no console access)
    const overlay = document.createElement('div');
    overlay.id = 'metrics-overlay';
    overlay.style.cssText = 'position:fixed;top:50px;right:10px;background:rgba(0,0,0,0.85);color:#0f0;padding:15px;font-family:monospace;font-size:14px;z-index:99999;border-radius:8px;min-width:200px;';
    overlay.innerHTML = `
      <b style="color:#87b82e;">Phaser.js Metrics (15s)</b><br><br>
      Load Time: ${this.loadTime} ms<br>
      Avg FPS: ${avgFPS}<br>
      Min FPS: ${minFPS}<br>
      Max FPS: ${maxFPS}<br>
      Memory: ${mem.usedHeap} MB<br>
      <br><small style="color:#888;">Tap to close</small>
    `;
    overlay.onclick = () => overlay.remove();
    document.body.appendChild(overlay);
  }
};

// ── Phaser scene ────────────────────────────────────────────────────────────
class RecorderScene extends Phaser.Scene {
  constructor() {
    super({ key: "RecorderScene" });
    this.manager = null;
    this.statusText = null;
    this.metricsText = null;
    this.buttons = {};
    this.previewVideo = null;
    this.previewTexture = null;
    this.fpsLogTimer = 0;
  }

  create() {
    const { width, height } = this.scale;

    // Status text
    this.statusText = this.add
      .text(width / 2, 30, "Ready – click Start Recording", {
        fontSize: "18px",
        color: "#333333",
        fontFamily: "Segoe UI, Arial, sans-serif",
        align: "center",
        wordWrap: { width: width - 40 },
      })
      .setOrigin(0.5);

    // Create MediaManager with state callback
    this.manager = createMediaManager((state, detail) =>
      this.onStateChange(state, detail),
      "phaser"
    );

    // Buttons
    const btnY = height - 40;
    this.buttons.start = this.createButton(width / 2 - 220, btnY, "Start Recording", () =>
      this.manager.startRecording()
    );
    this.buttons.save = this.createButton(width / 2, btnY, "Save", () =>
      this.manager.save()
    );
    this.buttons.view = this.createButton(width / 2 + 220, btnY, "View Result", () =>
      this.showPlayback()
    );

    // Initial button states
    this.setButtonEnabled(this.buttons.save, false);
    this.setButtonEnabled(this.buttons.view, false);

    // Hidden <video> for camera preview
    this.previewVideo = document.createElement("video");
    this.previewVideo.setAttribute("autoplay", "");
    this.previewVideo.setAttribute("playsinline", "");
    this.previewVideo.setAttribute("muted", "");
    this.previewVideo.muted = true;
    this.previewVideo.style.cssText =
      "position:absolute;width:1px;height:1px;opacity:0;pointer-events:none;";
    document.body.appendChild(this.previewVideo);

    // Camera preview area (grey placeholder)
    this.previewRect = this.add
      .rectangle(width / 2, height / 2 - 10, 480, 320, 0xe0e0e0)
      .setOrigin(0.5);

    // Preview border
    this.add.rectangle(width / 2, height / 2 - 10, 484, 324)
      .setStrokeStyle(2, 0x87b82e)
      .setOrigin(0.5);

    this.previewImage = null;

    // Metrics display
    this.metricsText = this.add
      .text(10, 10, "FPS: -- | Frame: -- ms", {
        fontSize: "14px",
        color: "#666666",
        fontFamily: "Segoe UI, Arial, sans-serif",
        backgroundColor: "rgba(255,255,255,0.8)",
        padding: { x: 6, y: 4 },
      })
      .setDepth(100);

    // Log loading time
    const loadTime = (performance.now() - loadStartTime).toFixed(0);
    console.log(`[Phaser] Loading time: ${loadTime} ms`);
    androidTVMetrics.loadTime = loadTime;

    // Show Android TV metrics summary after 15 seconds
    setTimeout(() => androidTVMetrics.showSummary(), 15000);
  }

  update(time, delta) {
    // Update metrics display
    const fps = Math.round(this.game.loop.actualFps);
    const frameTime = delta.toFixed(2);
    this.metricsText.setText(`FPS: ${fps} | Frame: ${frameTime} ms`);

    // Log metrics to console every second
    this.fpsLogTimer += delta;
    if (this.fpsLogTimer >= 1000) {
      console.log(`[Phaser] FPS: ${fps} | Frame time: ${frameTime} ms`);
      androidTVMetrics.fpsHistory.push(fps);
      this.fpsLogTimer = 0;
    }
    // Update camera preview texture every frame while recording
    if (
      this.manager &&
      this.manager.state === AppState.RECORDING &&
      this.previewVideo.readyState >= 2
    ) {
      if (!this.previewTexture) {
        this.previewTexture = this.textures.createCanvas(
          "camPreview",
          480,
          320
        );
        this.previewImage = this.add
          .image(this.scale.width / 2, this.scale.height / 2 - 10, "camPreview")
          .setOrigin(0.5);
        this.previewRect.setVisible(false);
      }
      const ctx = this.previewTexture.getContext();
      ctx.drawImage(this.previewVideo, 0, 0, 480, 320);
      this.previewTexture.refresh();
    }
  }

  // ── State change handler ────────────────────────────────────────────────
  onStateChange(state, detail) {
    this.statusText.setText(detail || state);

    // Button availability per state
    this.setButtonEnabled(this.buttons.start, state === AppState.IDLE || state === AppState.SAVED || state === AppState.ERROR);
    this.setButtonEnabled(this.buttons.save, state === AppState.RECORDED);
    this.setButtonEnabled(this.buttons.view, state === AppState.SAVED);

    // Colour-code status
    const colorMap = {
      [AppState.IDLE]: "#333333",
      [AppState.RECORDING]: "#c62828",
      [AppState.RECORDED]: "#87b82e",
      [AppState.SAVING]: "#e6a817",
      [AppState.SAVED]: "#3d6b1e",
      [AppState.ERROR]: "#c62828",
    };
    this.statusText.setColor(colorMap[state] || "#333333");

    // Attach camera stream to video element for preview (only once)
    if (state === AppState.RECORDING && this.manager.cameraStream && !this.previewVideo.srcObject) {
      this.previewVideo.srcObject = this.manager.cameraStream;
      this.previewVideo.play().catch(() => {});
    }

    // Clean up preview when recording finishes
    if (state !== AppState.RECORDING) {
      this.previewVideo.srcObject = null;
      if (this.previewImage) {
        this.previewImage.setVisible(false);
        this.previewRect.setVisible(true);
      }
      if (this.previewTexture) {
        this.textures.remove("camPreview");
        this.previewTexture = null;
      }
    }
  }

  // ── Show playback in HTML <video> ───────────────────────────────────────
  showPlayback() {
    const url = this.manager.getPlaybackUrl();
    if (!url) return;
    const area = document.getElementById("playback-area");
    const video = document.getElementById("playback-video");
    video.src = url;
    area.style.display = "block";

    // Fix WebM missing duration metadata so the seek bar works
    video.addEventListener("loadedmetadata", () => {
      if (video.duration === Infinity || isNaN(video.duration)) {
        video.currentTime = 1e101;
        video.addEventListener("timeupdate", function fix() {
          video.removeEventListener("timeupdate", fix);
          video.currentTime = 0;
        });
      }
    }, { once: true });
  }

  // ── UI helpers ──────────────────────────────────────────────────────────
  createButton(x, y, label, onClick) {
    const btn = this.add
      .text(x, y, label, {
        fontSize: "15px",
        fontFamily: "Segoe UI, Arial, sans-serif",
        backgroundColor: "#87b82e",
        color: "#ffffff",
        padding: { x: 16, y: 10 },
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true })
      .on("pointerdown", onClick);
    return btn;
  }

  setButtonEnabled(btn, enabled) {
    btn.setAlpha(enabled ? 1 : 0.35);
    if (enabled) {
      btn.setInteractive({ useHandCursor: true });
    } else {
      btn.disableInteractive();
    }
  }
}

// ── Phaser game configuration ───────────────────────────────────────────────
const config = {
  type: Phaser.AUTO,
  width: 900,
  height: 500,
  parent: "phaser-container",
  backgroundColor: "#ffffff",
  scene: [RecorderScene],
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  fps: {
    target: 0,        // No FPS limit (run as fast as possible)
    forceSetTimeOut: true,  // Use setTimeout instead of requestAnimationFrame for uncapped FPS
  },
};

new Phaser.Game(config);