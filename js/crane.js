import * as THREE from 'three';
import { createMetalTexture, createHazardTexture } from './textures.js?v=4';

export class RoughTerrainCrane {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.slewAngle = 0;
    this.boomAngle = 0.72;
    this.boomLength = 12.0;   // 10.0m ~ 36.0m（4段伸縮ブーム）
    this.maxBoomLength = 36.0;
    this.ropeLength = 5.5;    // 1.6m ~ 38.0m
    this.steerAngle = 0;
    this.wheelSpin = 0;
    this.outriggerLift = 0;

    const bodyTex = createMetalTexture('#d49419');
    const darkTex = createMetalTexture('#24292f');
    const hazardTex = createHazardTexture(4, 1);

    this.matYellow = new THREE.MeshStandardMaterial({
      map: bodyTex, roughness: 0.38, metalness: 0.35
    });
    this.matDark = new THREE.MeshStandardMaterial({
      map: darkTex, roughness: 0.65, metalness: 0.45
    });
    this.matSteel = new THREE.MeshStandardMaterial({
      color: 0xb8c0c8, roughness: 0.25, metalness: 0.85
    });
    this.matHazard = new THREE.MeshStandardMaterial({
      map: hazardTex, roughness: 0.5, metalness: 0.2
    });
    this.matRubber = new THREE.MeshStandardMaterial({
      color: 0x181a1d, roughness: 0.9, metalness: 0.05
    });
    this.matGlass = new THREE.MeshPhysicalMaterial({
      color: 0xaad4e6, transparent: true, opacity: 0.14,
      roughness: 0.08, metalness: 0.1, depthWrite: false
    });

    this.frontWheels = [];
    this.allWheels = [];

    this._buildChassis();
    this._buildTurretAndCabin();
    this._buildBoomAndCylinder();
    this._buildHookAndWire();
    this._buildLandingGuide();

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

    this.cabin = new THREE.Group();
    this.cabin.position.set(-0.62, 0.52, -0.55);
    this.turret.add(this.cabin);

    const floor = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.1, 2.1), this.matDark);
    floor.position.set(0, 0.05, 0);
    this.cabin.add(floor);

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(1.28, 1.75, 0.1), this.matDark);
    backWall.position.set(0, 0.92, 1.0);
    this.cabin.add(backWall);

    const pillarGeo = new THREE.BoxGeometry(0.08, 1.75, 0.08);
    const pillarPositions = [
      [-0.6, 0.92, -1.0], [0.6, 0.92, -1.0],
      [-0.6, 0.92, 0.95], [0.6, 0.92, 0.95]
    ];
    pillarPositions.forEach(([x, y, z]) => {
      const p = new THREE.Mesh(pillarGeo, this.matDark);
      p.position.set(x, y, z);
      p.castShadow = true;
      this.cabin.add(p);
    });

    const roofFront = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.08, 0.16), this.matDark);
    roofFront.position.set(0, 1.78, -0.96);
    const roofBack = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.08, 0.65), this.matDark);
    roofBack.position.set(0, 1.78, 0.68);
    const roofLeft = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 2.0), this.matDark);
    roofLeft.position.set(-0.58, 1.78, 0);
    const roofRight = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 2.0), this.matDark);
    roofRight.position.set(0.58, 1.78, 0);
    this.cabin.add(roofFront, roofBack, roofLeft, roofRight);

    const frontGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.14, 1.12), this.matGlass);
    frontGlass.position.set(0, 1.2, -0.98);
    const topGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 1.2), this.matGlass);
    topGlass.rotation.x = Math.PI / 2;
    topGlass.position.set(0, 1.76, -0.25);
    this.cabin.add(frontGlass, topGlass);

    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.62, 0.48), this.matDark);
    dash.position.set(0, 0.36, -0.78);
    this.cabin.add(dash);

    this.steeringWheel = new THREE.Group();
    this.steeringWheel.position.set(0, 0.72, -0.52);
    this.steeringWheel.rotation.x = 0.55;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.022, 8, 20), this.matRubber);
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.03, 0.02), this.matDark);
    this.steeringWheel.add(rim, spoke);
    this.cabin.add(this.steeringWheel);

    this.leftLeverPivot = this._createPhysicalLever(-0.38, 0.58, -0.35);
    this.rightLeverPivot = this._createPhysicalLever(0.38, 0.58, -0.35);
    this.cabin.add(this.leftLeverPivot, this.rightLeverPivot);

    this.cameraPivot = new THREE.Group();
    this.cameraPivot.position.set(0, 1.28, 0.05);
    this.cabin.add(this.cameraPivot);

    this.camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.12, 620);
    this.cameraPivot.add(this.camera);
  }

  _createPhysicalLever(x, y, z) {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);

    const boot = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 0.06, 10), this.matRubber);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.28, 8), this.matSteel);
    rod.position.y = 0.14;
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.02, 0.09, 10), this.matYellow);
    grip.position.y = 0.28;

    pivot.add(boot, rod, grip);
    return pivot;
  }

  _buildBoomAndCylinder() {
    this.boomPivot = new THREE.Group();
    this.boomPivot.position.set(0.55, 1.52, 1.35);
    this.turret.add(this.boomPivot);

    // 4段伸縮ブーム（全段に十分な重なりを確保し36mまで隙間なく伸縮）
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

    this.hookCamera = new THREE.PerspectiveCamera(58, 1.3, 0.2, 120);
    this.hookCamera.position.set(0, -0.3, 0);
    this.hookCamera.rotation.x = -Math.PI / 2;
    this.hookGroup.add(this.hookCamera);
  }

  _buildLandingGuide() {
    const ringGeo = new THREE.RingGeometry(0.7, 0.86, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xf0b429, transparent: true, opacity: 0.6, side: THREE.DoubleSide
    });
    this.landingRing = new THREE.Mesh(ringGeo, ringMat);
    this.landingRing.position.y = 0.04;
    this.scene.add(this.landingRing);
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

    // 4段伸縮ブーム均等展開 (10.0m ~ 36.0m => extTotal: 0 ~ 26.0m)
    const extTotal = Math.max(0, this.boomLength - 10.0);
    const extPerStage = extTotal / 3.0;
    const ext2 = extPerStage;
    const ext3 = extPerStage;
    const ext4 = extPerStage;

    this.boomSec2.position.set(0, 0, -5.0 - ext2);
    this.boomSec3.position.set(0, 0, -5.0 - ext2 - ext3);
    this.boomSec4.position.set(0, 0, -5.0 - ext2 - ext3 - ext4);
    this.boomHead.position.set(0, 0, -10.0 - ext2 - ext3 - ext4);

    this.turret.updateMatrixWorld(true);
    const pStart = this.cylBaseAnchor.position.clone();
    const pEndWorld = new THREE.Vector3();
    this.cylBoomAnchor.getWorldPosition(pEndWorld);
    const pEnd = this.turret.worldToLocal(pEndWorld);

    const diff = new THREE.Vector3().subVectors(pEnd, pStart);
    const len = diff.length();
    const dir = diff.clone().normalize();
    const up = new THREE.Vector3(0, 1, 0);
    const quat = new THREE.Quaternion().setFromUnitVectors(up, dir);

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

  updateHookVisual(tipWorldPos, hookWorldPos, isAttached, guideY = 0.04, isWorkMode = false) {
    this.hookGroup.position.copy(hookWorldPos);
    this.hookGroup.rotation.y = this.root.rotation.y + this.slewAngle;

    const diff = new THREE.Vector3().subVectors(hookWorldPos, tipWorldPos);
    const len = Math.max(0.1, diff.length());
    this.wireMesh.scale.set(1, len, 1);
    this.wireMesh.position.copy(tipWorldPos).addScaledVector(diff, 0.5);
    const dir = diff.clone().normalize();
    this.wireMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);

    this.landingRing.visible = isWorkMode;
    this.landingRing.position.set(hookWorldPos.x, guideY + 0.05, hookWorldPos.z);
    const scale = isAttached ? 1.6 : 0.95;
    this.landingRing.scale.set(scale, scale, 1);
    this.landingRing.material.color.setHex(isAttached ? 0x22c55e : 0xf0b429);
  }
}
