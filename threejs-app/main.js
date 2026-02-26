/**
 * Three.js implementation of the camera-recording demonstrator.
 *
 * Rendering block (framework-dependent):
 *   - Three.js scene with a camera-preview plane and interactive
 *     buttons rendered as canvas textures on meshes.
 *
 * Media block & Persistence block:
 *   - Delegated entirely to the shared media-utils module.
 */

import * as THREE from "three";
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
    console.log('Framework: Three.js');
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
      <b style="color:#87b82e;">Three.js Metrics (15s)</b><br><br>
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

// ── DOM references ──────────────────────────────────────────────────────────
const canvas = document.getElementById("three-canvas");

// ── Three.js setup ──────────────────────────────────────────────────────────
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setSize(900, 500);
renderer.setClearColor(0xffffff);

const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-450, 450, 250, -250, 0.1, 10);
camera.position.z = 1;

// Hidden <video> for camera feed
const previewVideo = document.createElement("video");
previewVideo.setAttribute("autoplay", "");
previewVideo.setAttribute("playsinline", "");
previewVideo.setAttribute("muted", "");
previewVideo.muted = true;
previewVideo.style.cssText =
  "position:absolute;width:1px;height:1px;opacity:0;pointer-events:none;";
document.body.appendChild(previewVideo);

// Plane geometry for live preview
const planeGeo = new THREE.PlaneGeometry(480, 320);
const placeholderMat = new THREE.MeshBasicMaterial({ color: 0xe0e0e0 });
const previewMesh = new THREE.Mesh(planeGeo, placeholderMat);
previewMesh.position.set(0, 20, 0);
scene.add(previewMesh);

// Green border around preview
const borderGeo = new THREE.PlaneGeometry(486, 326);
const borderMat = new THREE.MeshBasicMaterial({ color: 0x87b82e });
const borderMesh = new THREE.Mesh(borderGeo, borderMat);
borderMesh.position.set(0, 20, -0.01);
scene.add(borderMesh);

let videoTexture = null;

// ── Metrics counter variables ────────────────────────────────────────────────
let fpsFrameCount = 0;
let fpsLastTime = performance.now();
let currentFps = 0;
let currentFrameTime = 0;
let lastFrameTime = performance.now();
let loadingTimeLogged = false;

// ── Metrics display (canvas-based) ───────────────────────────────────────────
const metricsCanvas = document.createElement("canvas");
metricsCanvas.width = 220;
metricsCanvas.height = 24;
const metricsCtx = metricsCanvas.getContext("2d");
const metricsTexture = new THREE.CanvasTexture(metricsCanvas);
const metricsMat = new THREE.MeshBasicMaterial({
  map: metricsTexture,
  transparent: true,
});
const metricsMesh = new THREE.Mesh(new THREE.PlaneGeometry(220, 24), metricsMat);
metricsMesh.position.set(-335, 235, 0);
scene.add(metricsMesh);

function drawMetrics(fps, frameTime) {
  metricsCtx.clearRect(0, 0, 220, 24);
  metricsCtx.fillStyle = "rgba(255,255,255,0.8)";
  metricsCtx.fillRect(0, 0, 220, 24);
  metricsCtx.fillStyle = "#666666";
  metricsCtx.font = "14px Segoe UI, Arial, sans-serif";
  metricsCtx.textAlign = "left";
  metricsCtx.textBaseline = "middle";
  metricsCtx.fillText(`FPS: ${fps} | Frame: ${frameTime} ms`, 6, 12);
  metricsTexture.needsUpdate = true;
}
drawMetrics("--", "--");

// ── Status text (canvas-based) ──────────────────────────────────────────────
const statusCanvas = document.createElement("canvas");
statusCanvas.width = 700;
statusCanvas.height = 40;
const statusCtx = statusCanvas.getContext("2d");
const statusTexture = new THREE.CanvasTexture(statusCanvas);
const statusMat = new THREE.MeshBasicMaterial({
  map: statusTexture,
  transparent: true,
});
const statusMesh = new THREE.Mesh(new THREE.PlaneGeometry(700, 40), statusMat);
statusMesh.position.set(0, 220, 0);
scene.add(statusMesh);

function drawStatus(text, color = "#333333") {
  statusCtx.clearRect(0, 0, 700, 40);
  statusCtx.fillStyle = color;
  statusCtx.font = "18px Segoe UI, Arial, sans-serif";
  statusCtx.textAlign = "center";
  statusCtx.textBaseline = "middle";
  statusCtx.fillText(text, 350, 20);
  statusTexture.needsUpdate = true;
}
drawStatus("Ready – click Start Recording");

// ── Buttons (Three.js interactive planes) ───────────────────────────────────
const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();
const buttonMeshes = [];

function createButton(x, y, label, id) {
  const btnCanvas = document.createElement("canvas");
  btnCanvas.width = 200;
  btnCanvas.height = 44;
  const ctx = btnCanvas.getContext("2d");

  function draw(enabled) {
    ctx.clearRect(0, 0, 200, 44);
    ctx.fillStyle = enabled ? "#87b82e" : "#ccc";
    ctx.roundRect(0, 0, 200, 44, 8);
    ctx.fill();
    ctx.fillStyle = enabled ? "#ffffff" : "#888";
    ctx.font = "15px Segoe UI, Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, 100, 22);
    tex.needsUpdate = true;
  }

  const tex = new THREE.CanvasTexture(btnCanvas);
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(200, 44), mat);
  mesh.position.set(x, y, 0);
  mesh.userData = { id, enabled: true, draw };
  scene.add(mesh);
  buttonMeshes.push(mesh);
  draw(true);
  return mesh;
}

const btnStart = createButton(-230, -210, "Start Recording", "start");
const btnSave = createButton(0, -210, "Save", "save");
const btnView = createButton(230, -210, "View Result", "view");

function setEnabled(mesh, enabled) {
  mesh.userData.enabled = enabled;
  mesh.userData.draw(enabled);
}
setEnabled(btnSave, false);
setEnabled(btnView, false);

// ── Click handling ──────────────────────────────────────────────────────────
canvas.addEventListener("click", (event) => {
  const rect = canvas.getBoundingClientRect();
  mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(mouse, camera);

  const hits = raycaster.intersectObjects(buttonMeshes);
  if (hits.length === 0) return;
  const btn = hits[0].object;
  if (!btn.userData.enabled) return;

  switch (btn.userData.id) {
    case "start":
      mediaManager.startRecording();
      break;
    case "save":
      mediaManager.save();
      break;
    case "view":
      showPlayback();
      break;
  }
});

// Touch support for mobile
canvas.addEventListener("touchend", (event) => {
  event.preventDefault();
  const touch = event.changedTouches[0];
  const rect = canvas.getBoundingClientRect();
  mouse.x = ((touch.clientX - rect.left) / rect.width) * 2 - 1;
  mouse.y = -((touch.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(mouse, camera);

  const hits = raycaster.intersectObjects(buttonMeshes);
  if (hits.length === 0) return;
  const btn = hits[0].object;
  if (!btn.userData.enabled) return;

  switch (btn.userData.id) {
    case "start":
      mediaManager.startRecording();
      break;
    case "save":
      mediaManager.save();
      break;
    case "view":
      showPlayback();
      break;
  }
});

// ── Media manager ───────────────────────────────────────────────────────────
const mediaManager = createMediaManager((state, detail) => {
  const colorMap = {
    [AppState.IDLE]: "#333333",
    [AppState.RECORDING]: "#c62828",
    [AppState.RECORDED]: "#87b82e",
    [AppState.SAVING]: "#e6a817",
    [AppState.SAVED]: "#3d6b1e",
    [AppState.ERROR]: "#c62828",
  };
  drawStatus(detail || state, colorMap[state] || "#333333");

  setEnabled(btnStart, state === AppState.IDLE || state === AppState.SAVED || state === AppState.ERROR);
  setEnabled(btnSave, state === AppState.RECORDED);
  setEnabled(btnView, state === AppState.SAVED);

  // Attach camera stream for live preview (only once)
  if (state === AppState.RECORDING && mediaManager.cameraStream && !videoTexture) {
    previewVideo.srcObject = mediaManager.cameraStream;
    previewVideo.play().catch(() => {});
    videoTexture = new THREE.VideoTexture(previewVideo);
    videoTexture.minFilter = THREE.LinearFilter;
    previewMesh.material = new THREE.MeshBasicMaterial({ map: videoTexture });
  }

  if (state !== AppState.RECORDING) {
    previewVideo.srcObject = null;
    if (videoTexture) {
      videoTexture.dispose();
      videoTexture = null;
    }
    previewMesh.material = placeholderMat;
  }
}, "threejs");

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
function animate() {
  const now = performance.now();

  // Log loading time once on first frame
  if (!loadingTimeLogged) {
    const loadTime = (now - loadStartTime).toFixed(0);
    console.log(`[Three.js] Loading time: ${loadTime} ms`);
    androidTVMetrics.loadTime = loadTime;
    loadingTimeLogged = true;

    // Show Android TV metrics summary after 15 seconds
    setTimeout(() => androidTVMetrics.showSummary(), 15000);
  }

  // Calculate frame time
  currentFrameTime = now - lastFrameTime;
  lastFrameTime = now;

  // Calculate FPS (update display every second)
  fpsFrameCount++;
  const delta = now - fpsLastTime;

  if (delta >= 1000) {
    currentFps = Math.round((fpsFrameCount * 1000) / delta);
    fpsFrameCount = 0;
    fpsLastTime = now;
    console.log(`[Three.js] FPS: ${currentFps} | Frame time: ${currentFrameTime.toFixed(2)} ms`);
    androidTVMetrics.fpsHistory.push(currentFps);
  }

  // Update metrics display every frame
  drawMetrics(currentFps || "--", currentFrameTime.toFixed(2));

  renderer.render(scene, camera);

  // Use setTimeout(0) for uncapped FPS instead of requestAnimationFrame
  setTimeout(animate, 0);
}
animate();