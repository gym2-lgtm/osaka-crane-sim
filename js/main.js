import * as THREE from 'three';
import { setupClearDaySky } from './textures.js?v=7';
import { CraneAudio } from './audio.js?v=6';
import { RoughTerrainCrane } from './crane.js?v=6';
import { OsakaCityWorld } from './world.js?v=7';
import { CranePhysics } from './physics.js?v=6';
import { CraneUI } from './ui.js?v=6';

// スマホブラウザのピンチ拡大・ジェスチャー拡大を遮断（両手同時レバー操作は維持）
['gesturestart', 'gesturechange', 'gestureend'].forEach((ev) => {
  document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
});
document.addEventListener('touchmove', (e) => {
  if (e.touches.length > 1 || (e.scale && e.scale !== 1)) {
    e.preventDefault();
  }
}, { passive: false });
document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });

const container = document.getElementById('canvas-container');
const hookBox = document.getElementById('hookcam-box');

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance'
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
setupClearDaySky(scene, renderer);

const audio = new CraneAudio();
const world = new OsakaCityWorld(scene);
const crane = new RoughTerrainCrane(scene);
const physics = new CranePhysics(crane, world, audio);
const ui = new CraneUI(physics, crane, world, audio);

function onResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  crane.camera.aspect = w / h;
  crane.camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}
window.addEventListener('resize', onResize);

let started = false;
document.getElementById('btn-start').addEventListener('click', () => {
  audio.init();
  document.getElementById('start-overlay').classList.add('hidden');
  document.getElementById('hud').classList.remove('hidden');
  started = true;
});

let lastTime = performance.now();

function animate(now) {
  requestAnimationFrame(animate);
  const dt = (now - lastTime) / 1000;
  lastTime = now;

  if (started) {
    physics.step(dt, ui.input, (msg, isClear) => ui.showTempAlert(msg, isClear));
    world.updateSunTarget(crane.root.position.x, crane.root.position.z);
    world.updateEnvironment(dt, crane.root.position.x, crane.root.position.z, physics.attachedCargo);
    ui.updateHUD(dt);
  }

  const fullW = window.innerWidth;
  const fullH = window.innerHeight;

  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, fullW, fullH);
  renderer.render(scene, crane.camera);

  if (started && physics.mode === 'work' && !hookBox.classList.contains('hidden')) {
    const rect = hookBox.getBoundingClientRect();
    const headerH = 16;
    const vx = Math.round(rect.left + 1);
    const vw = Math.max(10, Math.round(rect.width - 2));
    const vh = Math.max(10, Math.round(rect.height - headerH - 1));
    const vy = Math.round(fullH - rect.bottom + 1);

    crane.hookCamera.aspect = vw / vh;
    crane.hookCamera.updateProjectionMatrix();

    world.setCargoGhostMode(physics.attachedCargo, true);

    renderer.setScissorTest(true);
    renderer.setScissor(vx, vy, vw, vh);
    renderer.setViewport(vx, vy, vw, vh);
    renderer.render(scene, crane.hookCamera);
    renderer.setScissorTest(false);

    world.setCargoGhostMode(physics.attachedCargo, false);
  }
}

requestAnimationFrame(animate);
