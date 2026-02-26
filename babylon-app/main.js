/**
 * Babylon.js implementation of the camera-recording demonstrator.
 *
 * Rendering block (framework-dependent):
 *   - Babylon scene with GUI buttons (via Babylon.GUI) and a live camera
 *     preview displayed on a plane using VideoTexture.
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
  summaryShown: false,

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
    if (this.summaryShown) return;
    this.summaryShown = true;

    const avgFPS = this.fpsHistory.length > 0
      ? Math.round(this.fpsHistory.reduce((a, b) => a + b, 0) / this.fpsHistory.length)
      : 0;
    const minFPS = this.fpsHistory.length > 0 ? Math.min(...this.fpsHistory) : 0;
    const maxFPS = this.fpsHistory.length > 0 ? Math.max(...this.fpsHistory) : 0;
    const mem = this.getMemory();

    console.log('=== ANDROID TV METRICS (15s) ===');
    console.log('Framework: Babylon.js');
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
      <b style="color:#87b82e;">Babylon.js Metrics (15s)</b><br><br>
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

// ── Babylon.js setup ────────────────────────────────────────────────────────
const canvas = document.getElementById("babylon-canvas");
const engine = new BABYLON.Engine(canvas, true, {
  deterministicLockstep: false,
  lockstepMaxSteps: 4,
});
engine.runRenderLoop = engine.runRenderLoop.bind(engine);

// Unlock FPS - disable vsync limiting
const scene = new BABYLON.Scene(engine);
scene.clearColor = new BABYLON.Color4(1, 1, 1, 1); // white

// Orthographic-style camera
const camera = new BABYLON.FreeCamera("cam", new BABYLON.Vector3(0, 0, -5), scene);
camera.setTarget(BABYLON.Vector3.Zero());
camera.mode = BABYLON.Camera.ORTHOGRAPHIC_CAMERA;
camera.orthoLeft = -4.5;
camera.orthoRight = 4.5;
camera.orthoTop = 2.5;
camera.orthoBottom = -2.5;

// Basic light
new BABYLON.HemisphericLight("light", new BABYLON.Vector3(0, 1, 0), scene);

// ── Camera preview plane ────────────────────────────────────────────────────
const previewPlane = BABYLON.MeshBuilder.CreatePlane("preview", {
  width: 4.8,
  height: 3.2,
}, scene);
previewPlane.position.y = 0.2;

const placeholderMat = new BABYLON.StandardMaterial("placeholder", scene);
placeholderMat.diffuseColor = new BABYLON.Color3(0.88, 0.88, 0.88);
placeholderMat.emissiveColor = new BABYLON.Color3(0.88, 0.88, 0.88);
placeholderMat.backFaceCulling = false;
previewPlane.material = placeholderMat;

// Green border plane (slightly behind and larger)
const borderPlane = BABYLON.MeshBuilder.CreatePlane("border", {
  width: 4.86,
  height: 3.26,
}, scene);
borderPlane.position.y = 0.2;
borderPlane.position.z = 0.01;
const borderMat = new BABYLON.StandardMaterial("borderMat", scene);
borderMat.diffuseColor = new BABYLON.Color3(0.53, 0.72, 0.18); // #87b82e
borderMat.emissiveColor = new BABYLON.Color3(0.53, 0.72, 0.18);
borderMat.backFaceCulling = false;
borderPlane.material = borderMat;

// Hidden <video> for camera feed
const previewVideo = document.createElement("video");
previewVideo.setAttribute("autoplay", "");
previewVideo.setAttribute("playsinline", "");
previewVideo.setAttribute("muted", "");
previewVideo.muted = true;
previewVideo.style.cssText =
  "position:absolute;width:1px;height:1px;opacity:0;pointer-events:none;";
document.body.appendChild(previewVideo);

let liveTexture = null;
let liveMaterial = null;

// ── Babylon GUI (full-screen overlay) ───────────────────────────────────────
const advancedTexture = BABYLON.GUI.AdvancedDynamicTexture.CreateFullscreenUI("UI");

// Status text (top center, above the preview area)
const statusText = new BABYLON.GUI.TextBlock("status");
statusText.text = "Ready – click Start Recording";
statusText.color = "#333333";
statusText.fontSize = 18;
statusText.fontFamily = "Segoe UI, Arial, sans-serif";
// Control position (where the TextBlock is placed in the UI)
statusText.horizontalAlignment = BABYLON.GUI.Control.HORIZONTAL_ALIGNMENT_CENTER;
statusText.verticalAlignment = BABYLON.GUI.Control.VERTICAL_ALIGNMENT_TOP;
// Text alignment within the control
statusText.textHorizontalAlignment = BABYLON.GUI.Control.HORIZONTAL_ALIGNMENT_CENTER;
statusText.textVerticalAlignment = BABYLON.GUI.Control.VERTICAL_ALIGNMENT_TOP;
statusText.top = "10px";
statusText.height = "30px";
advancedTexture.addControl(statusText);

// Metrics display (top-left corner, above the preview area)
const metricsText = new BABYLON.GUI.TextBlock("metrics");
metricsText.text = "FPS: -- | Frame: -- ms";
metricsText.color = "#666666";
metricsText.fontSize = 14;
metricsText.fontFamily = "Segoe UI, Arial, sans-serif";
// Control position (where the TextBlock is placed in the UI)
metricsText.horizontalAlignment = BABYLON.GUI.Control.HORIZONTAL_ALIGNMENT_LEFT;
metricsText.verticalAlignment = BABYLON.GUI.Control.VERTICAL_ALIGNMENT_TOP;
// Text alignment within the control
metricsText.textHorizontalAlignment = BABYLON.GUI.Control.HORIZONTAL_ALIGNMENT_LEFT;
metricsText.textVerticalAlignment = BABYLON.GUI.Control.VERTICAL_ALIGNMENT_TOP;
metricsText.left = "10px";
metricsText.top = "10px";
metricsText.width = "220px";
metricsText.height = "24px";
advancedTexture.addControl(metricsText);

// Button factory
function createGuiButton(name, label, left) {
  const btn = BABYLON.GUI.Button.CreateSimpleButton(name, label);
  btn.width = "180px";
  btn.height = "44px";
  btn.color = "#ffffff";
  btn.background = "#87b82e";
  btn.fontSize = 15;
  btn.fontFamily = "Segoe UI, Arial, sans-serif";
  btn.cornerRadius = 8;
  btn.horizontalAlignment = BABYLON.GUI.Control.HORIZONTAL_ALIGNMENT_CENTER;
  btn.verticalAlignment = BABYLON.GUI.Control.VERTICAL_ALIGNMENT_BOTTOM;
  btn.top = "-12px";
  btn.left = left;
  advancedTexture.addControl(btn);
  return btn;
}

const btnStart = createGuiButton("btnStart", "Start Recording", "-230px");
const btnSave = createGuiButton("btnSave", "Save", "0px");
const btnView = createGuiButton("btnView", "View Result", "230px");

function setEnabled(btn, enabled) {
  btn.isEnabled = enabled;
  btn.alpha = enabled ? 1 : 0.35;
}
setEnabled(btnSave, false);
setEnabled(btnView, false);

// ── Media manager ───────────────────────────────────────────────────────────
const mediaManager = createMediaManager((state, detail) => {
  statusText.text = detail || state;

  const colorMap = {
    [AppState.IDLE]: "#333333",
    [AppState.RECORDING]: "#c62828",
    [AppState.RECORDED]: "#87b82e",
    [AppState.SAVING]: "#e6a817",
    [AppState.SAVED]: "#3d6b1e",
    [AppState.ERROR]: "#c62828",
  };
  statusText.color = colorMap[state] || "#333333";

  setEnabled(btnStart, state === AppState.IDLE || state === AppState.SAVED || state === AppState.ERROR);
  setEnabled(btnSave, state === AppState.RECORDED);
  setEnabled(btnView, state === AppState.SAVED);

  // Attach camera stream for live preview (only once)
  if (state === AppState.RECORDING && mediaManager.cameraStream && !liveTexture) {
    previewVideo.srcObject = mediaManager.cameraStream;
    previewVideo.play().catch(() => {});
    liveMaterial = new BABYLON.StandardMaterial("liveMat", scene);
    liveMaterial.backFaceCulling = false;
    liveTexture = new BABYLON.VideoTexture("liveVideo", previewVideo, scene, false, true);
    liveTexture.vScale = -1; // flip vertically to correct upside-down camera
    liveMaterial.diffuseTexture = liveTexture;
    liveMaterial.emissiveTexture = liveTexture;
    previewPlane.material = liveMaterial;
  }

  if (state !== AppState.RECORDING) {
    previewVideo.srcObject = null;
    if (liveTexture) {
      liveTexture.dispose();
      liveTexture = null;
    }
    if (liveMaterial) {
      liveMaterial.dispose();
      liveMaterial = null;
    }
    previewPlane.material = placeholderMat;
  }
}, "babylon");

// ── Button click handlers ───────────────────────────────────────────────────
btnStart.onPointerUpObservable.add(() => mediaManager.startRecording());
btnSave.onPointerUpObservable.add(() => mediaManager.save());
btnView.onPointerUpObservable.add(() => showPlayback());

// ── Playback ────────────────────────────────────────────────────────────────
function showPlayback() {
  const url = mediaManager.getPlaybackUrl();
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

// ── Render loop (unlocked FPS for benchmarking) ─────────────────────────────
let lastTime = performance.now();
let loadingTimeLogged = false;
let frameCount = 0;
let fpsCalcTime = performance.now();
let calculatedFps = 0;

function renderLoop() {
  const now = performance.now();
  const delta = now - lastTime;
  lastTime = now;

  // Log loading time once on first frame
  if (!loadingTimeLogged) {
    const loadTime = (now - loadStartTime).toFixed(0);
    console.log(`[Babylon.js] Loading time: ${loadTime} ms`);
    androidTVMetrics.loadTime = loadTime;
    loadingTimeLogged = true;

    // Show Android TV metrics summary after 15 seconds
    setTimeout(() => androidTVMetrics.showSummary(), 15000);
  }

  // Calculate FPS manually for unlocked mode
  frameCount++;
  const fpsDelta = now - fpsCalcTime;
  if (fpsDelta >= 1000) {
    calculatedFps = Math.round((frameCount * 1000) / fpsDelta);
    frameCount = 0;
    fpsCalcTime = now;
    console.log(`[Babylon.js] FPS: ${calculatedFps} | Frame time: ${delta.toFixed(2)} ms`);
    androidTVMetrics.fpsHistory.push(calculatedFps);
  }

  // Update metrics display
  const frameTime = delta.toFixed(2);
  metricsText.text = `FPS: ${calculatedFps || "--"} | Frame: ${frameTime} ms`;

  scene.render();

  // Use setTimeout(0) for uncapped FPS instead of requestAnimationFrame
  setTimeout(renderLoop, 0);
}
renderLoop();

window.addEventListener("resize", () => engine.resize());