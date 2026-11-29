import * as THREE from 'three';
import { CraneAudio } from './audio.js';
import { RoughTerrainCrane } from './crane.js';
import { TestYardWorld } from './world.js';
import { CranePhysics } from './physics.js';
import { CraneUI } from './ui.js';

const container = document.getElementById('canvas-container');
const hookBox = document.getElementById('hookcam-box');

// レンダラー初期化（スマホ60fps最適化＋高品質トーンマッピング）
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance'
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
container.appendChild(renderer.domElement);

// シーン・各モジュール構築
const scene = new THREE.Scene();
const audio = new CraneAudio();
const world = new TestYardWorld(scene);
const crane = new RoughTerrainCrane(scene);
const physics = new CranePhysics(crane, world, audio);
const ui = new CraneUI(physics, crane, world);

// リサイズ対応
function onResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  crane.camera.aspect = w / h;
  crane.camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}
window.addEventListener('resize', onResize);

// 起動ボタン（音声有効化）
let started = false;
document.getElementById('btn-start').addEventListener('click', () => {
  audio.init();
  document.getElementById('start-overlay').classList.add('hidden');
  document.getElementById('hud').classList.remove('hidden');
  started = true;
});

// メインループ（60fps）
let lastTime = performance.now();

function animate(now) {
  requestAnimationFrame(animate);
  const dt = (now - lastTime) / 1000;
  lastTime = now;

  if (started) {
    physics.step(dt, ui.input);
    ui.updateHUD();
  }

  const fullW = window.innerWidth;
  const fullH = window.innerHeight;

  // 1. メイン視点（キャビン一人称）の描画
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, fullW, fullH);
  renderer.render(scene, crane.camera);

  // 2. フック真下カメラ（右上小窓）のシザー描画
  if (started) {
    const rect = hookBox.getBoundingClientRect();
    const headerH = 18;
    const vx = Math.round(rect.left + 1);
    const vw = Math.max(10, Math.round(rect.width - 2));
    const vh = Math.max(10, Math.round(rect.height - headerH - 1));
    const vy = Math.round(fullH - rect.bottom + 1);

    crane.hookCamera.aspect = vw / vh;
    crane.hookCamera.updateProjectionMatrix();

    renderer.setScissorTest(true);
    renderer.setScissor(vx, vy, vw, vh);
    renderer.setViewport(vx, vy, vw, vh);
    renderer.render(scene, crane.hookCamera);
    renderer.setScissorTest(false);
  }
}

requestAnimationFrame(animate);
