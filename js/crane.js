import * as THREE from 'three';
import { createMetalTexture, createHazardTexture } from './textures.js?v=6';

function createSideMirrorTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  // サイドミラーに映る空・街並み・アスファルトの反射グラデーション
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#4682b8');
  grad.addColorStop(0.42, '#9ec4e2');
  grad.addColorStop(0.46, '#5c6670');
  grad.addColorStop(0.56, '#363c44');
  grad.addColorStop(1.0, '#23282e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 256);

  // 白線の映り込み
  ctx.strokeStyle = 'rgba(235, 240, 245, 0.7)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(42, 130);
  ctx.lineTo(18, 256);
  ctx.stroke();

  // ガラスの光沢ハイライト
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(54, 0);
  ctx.lineTo(0, 160);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class RoughTerrainCrane {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.slewAngle = 0;
    this.boomAngle = 0.72;
    this.boomLength = 12.0;
    this.maxBoomLength = 36.0;
    this.ropeLength = 5.5;
    this.steerAngle = 0;
    this.wheelSpin = 0;
    this.outriggerLift = 0;

    const bodyTex = createMetalTexture('#d49419');
    const darkTex = createMetalTexture('#24292f');
    const hazardTex = createHazardTexture(4, 1);

    this.matYellow = new THREE.MeshStandardMaterial({
      map: bodyTex, roughness: 0.36, metalness: 0.38
    });
    this.matDark = new THREE.MeshStandardMaterial({
      map: darkTex, roughness: 0.62, metalness: 0.45
    });
    this.matCabinTrim = new THREE.MeshStandardMaterial({
      color: 0x1a2026, roughness: 0.55, metalness: 0.35
    });
    this.matSteel = new THREE.MeshStandardMaterial({
      color: 0xc2cbd4, roughness: 0.22, metalness: 0.88
    });
    this.matHazard = new THREE.MeshStandardMaterial({
      map: hazardTex, roughness: 0.48, metalness: 0.2
    });
    this.matRubber = new THREE.MeshStandardMaterial({
      color: 0x141619, roughness: 0.9, metalness: 0.05
    });
    this.matGlass = new THREE.MeshPhysicalMaterial({
      color: 0xd8f0ff, transparent: true, opacity: 0.08,
      roughness: 0.06, metalness: 0.1, depthWrite: false
    });
    this.matMirror = new THREE.MeshStandardMaterial({
      map: createSideMirrorTexture(), roughness: 0.08, metalness: 0.65
    });

    this.frontWheels = [];
    this.allWheels = [];

    this._buildChassis();
    this._buildTurretAndCabin();
    this._buildBoomAndCylinder();
    this._buildHookAndWire();
    this._buildContactShadowAndGuide();

    this.updateGeometry(0, 0, 0, 0);
  }

  _buildChassis() {
    this.chassis = new THREE.Group();
    this.root.add(this.chassis);

    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.55, 6.4), this.matDark);
    deck.position.set(0, 1.15, 0);
    deck.castShadow = true;
    deck.receiveShadow = true;
    this.chassis.add(deck);

    const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(2.86, 0.42, 0.32), this.matHazard);
    frontBumper.position.set(0, 1.05, -3.22);
    frontBumper.castShadow = true;
    this.chassis.add(frontBumper);

    const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(2.86, 0.42, 0.32), this.matHazard);
    rearBumper.position.set(0, 1.05, 3.22);
    rearBumper.castShadow = true;
    this.chassis.add(rearBumper);

    [-2.5, 2.5].forEach((z) => {
      const box = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.36, 0.55), this.matYellow);
      box.position.set(0, 0.92, z);
      box.castShadow = true;
      this.chassis.add(box);
    });

    const wheelGeo = new THREE.CylinderGeometry(0.68, 0.68, 0.52, 20);
    wheelGeo.rotateZ(Math.PI / 2);
    const hubGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.56, 12);
    hubGeo.rotateZ(Math.PI / 2);

    const positions = [
      { x: -1.35, z: -1.85, front: true },
      { x: 1.35, z: -1.85, front: true },
      { x: -1.35, z: 1.85, front: false },
      { x: 1.35, z: 1.85, front: false }
    ];

    positions.forEach((p) => {
      const pivot = new THREE.Group();
      pivot.position.set(p.x, 0.68, p.z);

      const spinGroup = new THREE.Group();
      const tire = new THREE.Mesh(wheelGeo, this.matRubber);
      tire.castShadow = true;
      const hub = new THREE.Mesh(hubGeo, this.matYellow);
      spinGroup.add(tire, hub);
      pivot.add(spinGroup);

      this.chassis.add(pivot);
      this.allWheels.push(spinGroup);
      if (p.front) this.frontWheels.push(pivot);
    });
  }

  _buildTurretAndCabin() {
    this.turret = new THREE.Group();
    this.turret.position.set(0, 1.48, 0.2);
    this.chassis.add(this.turret);

    const ring = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.2, 0.25, 20), this.matDark);
    ring.position.set(0, 0.1, 0);
    this.turret.add(ring);

    const base = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.32, 4.4), this.matYellow);
    base.position.set(0, 0.35, 0.3);
    base.castShadow = true;
    this.turret.add(base);

    const weight = new THREE.Mesh(new THREE.BoxGeometry(2.65, 1.15, 1.35), this.matYellow);
    weight.position.set(0, 1.05, 2.0);
    weight.castShadow = true;
    this.turret.add(weight);

    const weightStripe = new THREE.Mesh(new THREE.BoxGeometry(2.68, 0.32, 0.08), this.matHazard);
    weightStripe.position.set(0, 0.85, 2.68);
    this.turret.add(weightStripe);

    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.95, 2.4), this.matYellow);
    hood.position.set(0.75, 0.95, 0.2);
    hood.castShadow = true;
    this.turret.add(hood);

    // スリム立体キャビン
    this.cabin = new THREE.Group();
    this.cabin.position.set(-0.62, 0.52, -0.55);
    this.turret.add(this.cabin);

    const floor = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.1, 2.15), this.matCabinTrim);
    floor.position.set(0, 0.05, 0);
    this.cabin.add(floor);

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(1.36, 1.82, 0.1), this.matCabinTrim);
    backWall.position.set(0, 0.96, 1.02);
    this.cabin.add(backWall);

    // スリムな前傾Aピラー＆Bピラー
    const frontPillarGeo = new THREE.BoxGeometry(0.052, 1.72, 0.062);
    [-0.64, 0.64].forEach((x) => {
      const fp = new THREE.Mesh(frontPillarGeo, this.matCabinTrim);
      fp.position.set(x, 1.05, -0.96);
      fp.rotation.x = 0.14;
      this.cabin.add(fp);

      const bp = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.82, 0.06), this.matCabinTrim);
      bp.position.set(x, 0.96, 0.96);
      this.cabin.add(bp);
    });

    // ルーフ枠
    const roofFront = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.055, 0.10), this.matCabinTrim);
    roofFront.position.set(0, 1.88, -0.84);
    const roofBack = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.07, 0.56), this.matCabinTrim);
    roofBack.position.set(0, 1.88, 0.72);
    const roofLeft = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, 1.95), this.matCabinTrim);
    roofLeft.position.set(-0.64, 1.88, 0.06);
    const roofRight = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, 1.95), this.matCabinTrim);
    roofRight.position.set(0.64, 1.88, 0.06);
    this.cabin.add(roofFront, roofBack, roofLeft, roofRight);

    // フロントガラス下端ゴム枠（ワイパーが接地する土台）
    const lowerWindshieldSeal = new THREE.Mesh(
      new THREE.BoxGeometry(1.32, 0.065, 0.075),
      this.matCabinTrim
    );
    lowerWindshieldSeal.position.set(0, 0.65, -1.015);
    lowerWindshieldSeal.rotation.x = 0.14;
    this.cabin.add(lowerWindshieldSeal);

    // 透明ガラス
    const frontGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.22, 1.22), this.matGlass);
    frontGlass.position.set(0, 1.25, -0.95);
    frontGlass.rotation.x = 0.14;
    const topGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 1.22), this.matGlass);
    topGlass.rotation.x = Math.PI / 2;
    topGlass.position.set(0, 1.86, -0.18);
    this.cabin.add(frontGlass, topGlass);

    // ワイパー（フロント下端シールにピボットを接地させ、ガラスに沿って水平に配置）
    const wiperPivot = new THREE.Group();
    wiperPivot.position.set(0.42, 0.675, -1.03);
    wiperPivot.rotation.x = 0.14;
    const wiperRootCap = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.025, 8), this.matRubber);
    wiperRootCap.rotation.x = Math.PI / 2;
    const wiperArm = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.014, 0.014), this.matRubber);
    wiperArm.position.set(-0.15, 0.018, 0);
    wiperArm.rotation.z = -0.12;
    const wiperBlade = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.016, 0.016), this.matRubber);
    wiperBlade.position.set(-0.42, 0.036, 0);
    wiperBlade.rotation.z = -0.02;
    wiperPivot.add(wiperRootCap, wiperArm, wiperBlade);
    this.cabin.add(wiperPivot);

    // 左右サイドミラー（鏡面を運転席側 +Z に向けて配置）
    [-0.77, 0.77].forEach((x) => {
      const sign = Math.sign(x);
      const upperArm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.02, 0.02), this.matCabinTrim);
      upperArm.position.set(x - sign * 0.06, 1.16, -0.95);
      const lowerArm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.02, 0.02), this.matCabinTrim);
      lowerArm.position.set(x - sign * 0.06, 0.92, -0.95);

      const mirrorHead = new THREE.Group();
      mirrorHead.position.set(x + sign * 0.02, 1.04, -0.95);
      mirrorHead.rotation.y = sign * 0.24;

      const housing = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.28, 0.036), this.matCabinTrim);
      const mirrorGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.25), this.matMirror);
      mirrorGlass.position.set(0, 0, 0.020);
      mirrorHead.add(housing, mirrorGlass);

      this.cabin.add(upperArm, lowerArm, mirrorHead);
    });

    // ダッシュボード＆計器パネル
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.52, 0.48), this.matCabinTrim);
    dash.position.set(0, 0.40, -0.82);
    this.cabin.add(dash);

    const meterHood = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.11, 0.18), this.matDark);
    meterHood.position.set(0, 0.69, -0.78);
    const gaugePanel = new THREE.Mesh(
      new THREE.PlaneGeometry(0.40, 0.075),
      new THREE.MeshBasicMaterial({ color: 0x1e3a5f })
    );
    gaugePanel.position.set(0, 0.68, -0.688);
    this.cabin.add(meterHood, gaugePanel);

    // ステアリング
    this.steeringWheel = new THREE.Group();
    this.steeringWheel.position.set(0, 0.64, -0.56);
    this.steeringWheel.rotation.x = 0.58;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.02, 8, 20), this.matRubber);
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.028, 0.02), this.matDark);
    this.steeringWheel.add(rim, spoke);
    this.cabin.add(this.steeringWheel);

    // 2本物理レバー
    this.leftLeverPivot = this._createPhysicalLever(-0.40, 0.54, -0.38);
    this.rightLeverPivot = this._createPhysicalLever(0.40, 0.54, -0.38);
    this.cabin.add(this.leftLeverPivot, this.rightLeverPivot);

    // 運転席視点カメラ
    this.cameraPivot = new THREE.Group();
    this.cameraPivot.position.set(0, 1.30, -0.02);
    this.cabin.add(this.cameraPivot);

    this.camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.12, 720);
    this.cameraPivot.add(this.camera);
  }

  _createPhysicalLever(x, y, z) {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);

    const boot = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.055, 0.05, 10), this.matRubber);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.25, 8), this.matSteel);
    rod.position.y = 0.13;
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.018, 0.085, 10), this.matYellow);
    grip.position.y = 0.26;

    pivot.add(boot, rod, grip);
    return pivot;
  }

  _buildBoomAndCylinder() {
    this.boomPivot = new THREE.Group();
    this.boomPivot.position.set(0.55, 1.52, 1.35);
    this.turret.add(this.boomPivot);

    this.boomBaseMarker = new THREE.Object3D();
    this.boomBaseMarker.position.set(0, 0, 0);
    this.boomPivot.add(this.boomBaseMarker);

    this.boomSec1 = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.90, 10.5), this.matYellow);
    this.boomSec1.position.set(0, 0, -5.25);
    this.boomSec1.castShadow = true;
    this.boomPivot.add(this.boomSec1);

    this.boomSec2 = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.76, 10.0), this.matYellow);
    this.boomSec2.castShadow = true;
    this.boomPivot.add(this.boomSec2);

    this.boomSec3 = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.64, 10.0), this.matYellow);
    this.boomSec3.castShadow = true;
    this.boomPivot.add(this.boomSec3);

    this.boomSec4 = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.52, 10.0), this.matYellow);
    this.boomSec4.castShadow = true;
    this.boomPivot.add(this.boomSec4);

    this.boomHead = new THREE.Group();
    const headBox = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.68, 0.85), this.matDark);
    const sheave = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.18, 16), this.matSteel);
    sheave.rotation.z = Math.PI / 2;
    sheave.position.set(0, -0.15, -0.35);
    this.boomHead.add(headBox, sheave);
    this.boomPivot.add(this.boomHead);

    this.boomTipMarker = new THREE.Object3D();
    this.boomTipMarker.position.set(0, -0.35, -0.45);
    this.boomHead.add(this.boomTipMarker);

    this.cylBaseAnchor = new THREE.Object3D();
    this.cylBaseAnchor.position.set(0.55, 0.72, -0.65);
    this.turret.add(this.cylBaseAnchor);

    this.cylBoomAnchor = new THREE.Object3D();
    this.cylBoomAnchor.position.set(0, -0.42, -3.6);
    this.boomPivot.add(this.cylBoomAnchor);

    this.cylTube = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 1, 12), this.matDark);
    this.cylRod = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 1, 12), this.matSteel);
    this.turret.add(this.cylTube, this.cylRod);
  }

  _buildHookAndWire() {
    const wireGeo = new THREE.CylinderGeometry(0.025, 0.025, 1, 6);
    this.wireMesh = new THREE.Mesh(wireGeo, this.matSteel);
    this.scene.add(this.wireMesh);

    this.hookGroup = new THREE.Group();
    const block = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.58, 0.28), this.matHazard);
    block.castShadow = true;

    const shank = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.24, 8), this.matDark);
    shank.position.y = -0.38;

    const hookCurve = new THREE.Mesh(
      new THREE.TorusGeometry(0.16, 0.045, 8, 16, Math.PI * 1.45),
      this.matDark
    );
    hookCurve.position.set(0.04, -0.58, 0);
    hookCurve.rotation.z = Math.PI * 0.85;

    this.hookGroup.add(block, shank, hookCurve);
    this.scene.add(this.hookGroup);

    this.hookCamera = new THREE.PerspectiveCamera(56, 1.3, 0.2, 140);
    this.scene.add(this.hookCamera);
  }

  _buildContactShadowAndGuide() {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(64, 64, 12, 64, 64, 62);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.78)');
    grad.addColorStop(0.65, 'rgba(0, 0, 0, 0.32)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);

    const shadowTex = new THREE.CanvasTexture(canvas);
    const shadowGeo = new THREE.PlaneGeometry(2.6, 2.6);
    shadowGeo.rotateX(-Math.PI / 2);
    this.contactShadow = new THREE.Mesh(
      shadowGeo,
      new THREE.MeshBasicMaterial({
        map: shadowTex, transparent: true, opacity: 0.45, depthWrite: false
      })
    );
    this.scene.add(this.contactShadow);

    const ringGeo = new THREE.RingGeometry(0.72, 0.88, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xf0b429, transparent: true, opacity: 0.58, side: THREE.DoubleSide
    });
    this.landingRing = new THREE.Mesh(ringGeo, ringMat);
    this.landingRing.position.y = 0.04;
    this.scene.add(this.landingRing);
  }

  getBoomBaseWorldPosition(target = new THREE.Vector3()) {
    this.root.updateMatrixWorld(true);
    return this.boomBaseMarker.getWorldPosition(target);
  }

  getBoomTipWorldPosition(target = new THREE.Vector3()) {
    this.root.updateMatrixWorld(true);
    return this.boomTipMarker.getWorldPosition(target);
  }

  updateGeometry(leftX, leftY, rightX, rightY, pitchOffset = 0, rollOffset = 0, vibY = 0) {
    this.chassis.position.y = this.outriggerLift + vibY;
    this.chassis.rotation.x = pitchOffset;
    this.chassis.rotation.z = rollOffset;

    this.turret.rotation.y = this.slewAngle;
    this.boomPivot.rotation.x = this.boomAngle;

    const extTotal = Math.max(0, this.boomLength - 10.0);
    const extPerStage = extTotal / 3.0;

    this.boomSec2.position.set(0, 0, -5.0 - extPerStage);
    this.boomSec3.position.set(0, 0, -5.0 - extPerStage * 2);
    this.boomSec4.position.set(0, 0, -5.0 - extPerStage * 3);
    this.boomHead.position.set(0, 0, -10.0 - extPerStage * 3);

    this.turret.updateMatrixWorld(true);
    const pStart = this.cylBaseAnchor.position.clone();
    const pEndWorld = new THREE.Vector3();
    this.cylBoomAnchor.getWorldPosition(pEndWorld);
    const pEnd = this.turret.worldToLocal(pEndWorld);

    const diff = new THREE.Vector3().subVectors(pEnd, pStart);
    const len = diff.length();
    const dir = diff.clone().normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);

    const tubeLen = Math.min(len * 0.58, 2.4);
    this.cylTube.scale.set(1, tubeLen, 1);
    this.cylTube.position.copy(pStart).addScaledVector(dir, tubeLen * 0.5);
    this.cylTube.quaternion.copy(quat);

    this.cylRod.scale.set(1, len, 1);
    this.cylRod.position.copy(pStart).addScaledVector(dir, len * 0.5);
    this.cylRod.quaternion.copy(quat);

    this.frontWheels.forEach((p) => { p.rotation.y = this.steerAngle; });
    this.allWheels.forEach((w) => { w.rotation.x = this.wheelSpin; });
    this.steeringWheel.rotation.z = this.steerAngle * 3.5;

    this.leftLeverPivot.rotation.x = -leftY * 0.38;
    this.leftLeverPivot.rotation.z = -leftX * 0.38;
    this.rightLeverPivot.rotation.x = -rightY * 0.38;
    this.rightLeverPivot.rotation.z = -rightX * 0.38;
  }

  updateHookVisual(tipWorldPos, hookWorldPos, attachedCargo, guideY = 0.04, isWorkMode = false) {
    const isAttached = !!attachedCargo;
    this.hookGroup.position.copy(hookWorldPos);
    const worldYaw = this.root.rotation.y + this.slewAngle;
    this.hookGroup.rotation.y = worldYaw;

    const diff = new THREE.Vector3().subVectors(hookWorldPos, tipWorldPos);
    const len = Math.max(0.1, diff.length());
    this.wireMesh.scale.set(1, len, 1);
    this.wireMesh.position.copy(tipWorldPos).addScaledVector(diff, 0.5);
    const dir = diff.clone().normalize();
    this.wireMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);

    const bottomY = isAttached
      ? hookWorldPos.y - 0.65 - attachedCargo.size.y
      : hookWorldPos.y - 0.72;
    const clearance = Math.max(0, bottomY - guideY);

    this.contactShadow.visible = isWorkMode;
    this.contactShadow.position.set(hookWorldPos.x, guideY + 0.04, hookWorldPos.z);
    const baseSize = isAttached
      ? Math.max(attachedCargo.size.x, attachedCargo.size.z) * 0.62
      : 0.75;
    const spread = baseSize * (1 + Math.min(1.6, clearance * 0.08));
    this.contactShadow.scale.set(spread, spread, 1);
    this.contactShadow.material.opacity = THREE.MathUtils.clamp(0.78 - clearance * 0.055, 0.16, 0.78);

    this.landingRing.visible = isWorkMode;
    this.landingRing.position.set(hookWorldPos.x, guideY + 0.055, hookWorldPos.z);
    const rScale = isAttached ? 1.55 : 0.9;
    this.landingRing.scale.set(rScale, rScale, 1);
    this.landingRing.material.color.setHex(isAttached ? 0x22c55e : 0xf0b429);

    const backX = Math.sin(worldYaw);
    const backZ = Math.cos(worldYaw);
    const camHeight = isAttached ? 5.6 : 4.2;
    const camBack = isAttached ? 4.4 : 2.6;
    this.hookCamera.position.set(
      hookWorldPos.x + backX * camBack,
      Math.max(guideY + 2.8, hookWorldPos.y + camHeight),
      hookWorldPos.z + backZ * camBack
    );
    const lookY = guideY + Math.min(clearance * 0.45, 2.2);
    this.hookCamera.lookAt(hookWorldPos.x, lookY, hookWorldPos.z);
  }
}
