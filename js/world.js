import * as THREE from 'three';
import {
  createAsphaltMaterial,
  createConcreteMaterial,
  createRoadTexture,
  createRoadArrowTexture,
  createCrosswalkTexture,
  createSidewalkTexture,
  createFacadeMaterial,
  createShopfrontTexture,
  createFenceTexture,
  createWorkNoticeTexture,
  createRoadSignTexture,
  createWaterTexture,
  createSignboardTexture,
  createParkingMarkingTexture,
  createContainerTextures,
  createMetalTexture,
  createBarkTexture,
  createGinkgoLeafTexture,
  loadOptionalGLB
} from './textures.js?v=7';

export class OsakaCityWorld {
  constructor(scene) {
    this.scene = scene;
    this.cargos = [];
    this.zones = [];
    this.parkingZones = [];
    this.platforms = [];
    this.colliders3D = [];
    this.waterMeshes = [];
    this.envTime = 0;

    this.parkingTex = createParkingMarkingTexture();

    this.missions = {
      dotonbori: {
        title: '道頓堀 工事区画',
        total: 2,
        done: 0,
        cleared: false
      },
      namba: {
        title: '難波 資材ヤード',
        total: 2,
        done: 0,
        cleared: false,
        timerActive: false,
        timeLeft: 120.0,
        failed: false
      }
    };

    this.spawnPoints = {
      midosuji: { x: 0, z: -42, heading: Math.PI, name: '御堂筋(心斎橋)' },
      dotonbori: { x: -21, z: 8, heading: Math.PI * 0.9, name: '道頓堀 工事区画' },
      namba: { x: 22, z: 80, heading: -Math.PI * 0.65, name: '難波 資材ヤード' }
    };

    this._setupLighting();
    this._buildGroundAndMidosuji();
    this._buildDotonboriRiverAndBridge();
    this._buildStreetDetails();
    this._buildCityBuildings();
    this._buildDotonboriSite();
    this._buildNambaYard();
    this._buildDistantSkylineAndTsutenkaku();
  }

  _setupLighting() {
    this.scene.fog = new THREE.FogExp2(0x9ec4e2, 0.0010);

    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x3b424c, 0.35);
    this.scene.add(hemi);

    this.sun = new THREE.DirectionalLight(0xfff4e0, 1.95);
    this.sun.position.set(48, 95, 36);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.width = 2048;
    this.sun.shadow.mapSize.height = 2048;
    this.sun.shadow.camera.near = 10;
    this.sun.shadow.camera.far = 260;
    const d = 72;
    this.sun.shadow.camera.left = -d;
    this.sun.shadow.camera.right = d;
    this.sun.shadow.camera.top = d;
    this.sun.shadow.camera.bottom = -d;
    this.sun.shadow.bias = -0.0004;

    this.sunTarget = new THREE.Object3D();
    this.scene.add(this.sunTarget);
    this.sun.target = this.sunTarget;
    this.scene.add(this.sun);
  }

  updateSunTarget(cx, cz) {
    this.sunTarget.position.set(cx, 0, cz);
    this.sun.position.set(cx + 48, 95, cz + 36);
  }

  updateEnvironment(dt, craneX, craneZ, attachedCargo) {
    this.envTime += dt;
    for (const w of this.waterMeshes) {
      w.material.map.offset.x += dt * 0.035;
    }

    for (const pz of this.parkingZones) {
      const dist = Math.hypot(craneX - pz.x, craneZ - pz.z);
      pz.occupied = dist < pz.radius;
      pz.mat.color.setHex(pz.occupied ? 0x4ade80 : 0xffffff);
    }

    const pulse = 0.5 + 0.5 * Math.sin(this.envTime * 5.2);
    for (const c of this.cargos) {
      if (c.isMissionCargo && !c.completed && !c.attached) {
        c.updatePulse(pulse);
      } else {
        c.updatePulse(0);
      }
    }

    for (const z of this.zones) {
      if (z.completed) {
        z.mat.color.setHex(0x22c55e);
        z.mat.opacity = 0.95;
      } else if (attachedCargo && attachedCargo.tag === z.cargoTag) {
        z.mat.color.setHex(z.baseColor);
        z.mat.opacity = 0.52 + 0.48 * pulse;
      } else {
        z.mat.color.setHex(z.baseColor);
        z.mat.opacity = 0.85;
      }
    }
  }

  setCargoGhostMode(cargo, isGhost) {
    if (!cargo) return;
    cargo.bodyMat.transparent = isGhost;
    cargo.bodyMat.opacity = isGhost ? 0.30 : 1.0;
    cargo.bodyMat.depthWrite = !isGhost;
    cargo.bandMat.transparent = isGhost;
    cargo.bandMat.opacity = isGhost ? 0.55 : 1.0;
  }

  isInParkingZone(areaId) {
    const pz = this.parkingZones.find((p) => p.areaId === areaId);
    return pz ? pz.occupied : false;
  }

  _addCollider3D(minX, maxX, minY, maxY, minZ, maxZ, driveOnly = false) {
    this.colliders3D.push({ minX, maxX, minY, maxY, minZ, maxZ, driveOnly });
  }

  _addLayeredBuilding(x, z, w, h, d, facadeMat, shopMat, roofMat, registerCollider = true) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const shopH = Math.min(4.2, h * 0.25);
    const bodyH = Math.max(4.0, h - shopH);

    const shopMesh = new THREE.Mesh(new THREE.BoxGeometry(w, shopH, d), shopMat);
    shopMesh.position.y = shopH * 0.5;
    shopMesh.castShadow = true;
    shopMesh.receiveShadow = true;
    group.add(shopMesh);

    const awning = new THREE.Mesh(new THREE.BoxGeometry(w + 0.45, 0.28, d + 0.45), roofMat);
    awning.position.y = shopH;
    group.add(awning);

    const bodyMesh = new THREE.Mesh(new THREE.BoxGeometry(w - 0.15, bodyH, d - 0.15), facadeMat);
    bodyMesh.position.y = shopH + bodyH * 0.5;
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    group.add(bodyMesh);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 0.7, d + 0.1), roofMat);
    cap.position.y = h + 0.35;
    group.add(cap);

    const pent = new THREE.Mesh(new THREE.BoxGeometry(w * 0.36, 2.8, d * 0.36), roofMat);
    pent.position.set(w * 0.12, h + 1.8, -d * 0.1);
    pent.castShadow = true;
    group.add(pent);

    const ac = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.4, 1.8), roofMat);
    ac.position.set(-w * 0.2, h + 1.1, d * 0.18);
    group.add(ac);

    this.scene.add(group);

    if (registerCollider) {
      this._addCollider3D(
        x - w * 0.5, x + w * 0.5,
        0, h + 3.0,
        z - d * 0.5, z + d * 0.5,
        false
      );
    }
    return group;
  }

  _buildGroundAndMidosuji() {
    this.asphaltMat = createAsphaltMaterial(42, 42);
    this.concreteMat = createConcreteMaterial(3, 3);

    const northGround = new THREE.Mesh(new THREE.PlaneGeometry(360, 238), this.asphaltMat);
    northGround.rotation.x = -Math.PI / 2;
    northGround.position.set(0, 0, -81);
    northGround.receiveShadow = true;
    this.scene.add(northGround);

    const southGround = new THREE.Mesh(new THREE.PlaneGeometry(360, 180), this.asphaltMat);
    southGround.rotation.x = -Math.PI / 2;
    southGround.position.set(0, 0, 146);
    southGround.receiveShadow = true;
    this.scene.add(southGround);

    const roadMat = new THREE.MeshStandardMaterial({
      map: createRoadTexture(26), roughness: 0.78, metalness: 0.05
    });
    const midosujiMain = new THREE.Mesh(new THREE.PlaneGeometry(20, 340), roadMat);
    midosujiMain.rotation.x = -Math.PI / 2;
    midosujiMain.position.set(0, 0.025, 0);
    midosujiMain.receiveShadow = true;
    this.scene.add(midosujiMain);

    const sideRoadMat = new THREE.MeshStandardMaterial({ color: 0x353b42, roughness: 0.84 });
    [-13.8, 13.8].forEach((x) => {
      const sr = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 340), sideRoadMat);
      sr.rotation.x = -Math.PI / 2;
      sr.position.set(x, 0.022, 0);
      sr.receiveShadow = true;
      this.scene.add(sr);
    });

    const crossRoadMat = new THREE.MeshStandardMaterial({
      map: createRoadTexture(16), roughness: 0.8
    });
    [-58, 124].forEach((z) => {
      const cr = new THREE.Mesh(new THREE.PlaneGeometry(18, 280), crossRoadMat);
      cr.rotation.x = -Math.PI / 2;
      cr.rotation.z = Math.PI / 2;
      cr.position.set(0, 0.028, z);
      cr.receiveShadow = true;
      this.scene.add(cr);
    });

    const sidewalkMat = new THREE.MeshStandardMaterial({
      map: createSidewalkTexture(2, 46), roughness: 0.85
    });
    const sidewalkSegments = [
      { x: -18.2, z: -118, w: 5.0, d: 100 },
      { x: 18.2, z: -118, w: 5.0, d: 100 },
      { x: -18.2, z: -24, w: 5.0, d: 48 },
      { x: 18.2, z: -5, w: 5.0, d: 86 },
      { x: -18.2, z: 86, w: 5.0, d: 58 },
      { x: 18.2, z: 62, w: 5.0, d: 10 }
    ];
    sidewalkSegments.forEach((s) => {
      const sw = new THREE.Mesh(new THREE.BoxGeometry(s.w, 0.22, s.d), sidewalkMat);
      sw.position.set(s.x, 0.11, s.z);
      sw.receiveShadow = true;
      this.scene.add(sw);
    });

    const curbMat = new THREE.MeshStandardMaterial({ color: 0xbac1c8, roughness: 0.8 });
    [-11.0, 11.0].forEach((x) => {
      [
        { z: -116, d: 96 },
        { z: -6, d: 84 },
        { z: 86, d: 56 }
      ].forEach((seg) => {
        const curb = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.24, seg.d), curbMat);
        curb.position.set(x, 0.12, seg.z);
        curb.receiveShadow = true;
        this.scene.add(curb);
      });
    });

    // 横断歩道と手前の停止線
    const cwMat = new THREE.MeshBasicMaterial({
      map: createCrosswalkTexture(), transparent: true, opacity: 0.92
    });
    const stopMat = new THREE.MeshBasicMaterial({ color: 0xe6ecf2 });
    [-47, -69, 32, 112].forEach((z) => {
      const cw = new THREE.Mesh(new THREE.PlaneGeometry(20, 4.2), cwMat);
      cw.rotation.x = -Math.PI / 2;
      cw.position.set(0, 0.036, z);
      this.scene.add(cw);

      const stopLine = new THREE.Mesh(new THREE.PlaneGeometry(19.6, 0.45), stopMat);
      stopLine.rotation.x = -Math.PI / 2;
      stopLine.position.set(0, 0.036, z - 3.6);
      this.scene.add(stopLine);
    });

    // 路面ペイント矢印（御堂筋の南向き・北向き車線）
    const straightArrowMat = new THREE.MeshBasicMaterial({
      map: createRoadArrowTexture('straight'), transparent: true, opacity: 0.85
    });
    const rightArrowMat = new THREE.MeshBasicMaterial({
      map: createRoadArrowTexture('right'), transparent: true, opacity: 0.85
    });
    [-35, 18, 98].forEach((z) => {
      [-7.2, -2.4, 2.4].forEach((x) => {
        const arr = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 4.8), straightArrowMat);
        arr.rotation.x = -Math.PI / 2;
        arr.rotation.z = Math.PI;
        arr.position.set(x, 0.035, z);
        this.scene.add(arr);
      });
      const rArr = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 4.8), rightArrowMat);
      rArr.rotation.x = -Math.PI / 2;
      rArr.rotation.z = Math.PI;
      rArr.position.set(7.2, 0.035, z);
      this.scene.add(rArr);
    });
  }

  _buildDotonboriRiverAndBridge() {
    const waterMat = new THREE.MeshStandardMaterial({
      map: createWaterTexture(16, 3),
      roughness: 0.14,
      metalness: 0.55
    });
    const river = new THREE.Mesh(new THREE.PlaneGeometry(340, 20), waterMat);
    river.rotation.x = -Math.PI / 2;
    river.position.set(0, -1.1, 47);
    this.scene.add(river);
    this.waterMeshes.push(river);

    const bankConfigs = [
      { x: -94.9, z: 37.5, w: 150.2 },
      { x:  94.9, z: 37.5, w: 150.2 },
      { x: -94.9, z: 56.5, w: 150.2 },
      { x:  94.9, z: 56.5, w: 150.2 }
    ];
    bankConfigs.forEach((b) => {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(b.w, 1.5, 1.8), this.concreteMat);
      wall.position.set(b.x, -0.4, b.z);
      wall.receiveShadow = true;
      this.scene.add(wall);
    });

    [37.5, 56.5].forEach((z) => {
      const underWall = new THREE.Mesh(new THREE.BoxGeometry(39.6, 1.1, 1.4), this.concreteMat);
      underWall.position.set(0, -0.9, z);
      this.scene.add(underWall);
    });

    this._addCollider3D(-170, -19.5, -2, 1.5, 37.5, 56.5, true);
    this._addCollider3D(19.5, 170, -2, 1.5, 37.5, 56.5, true);

    const bridgeSlab = new THREE.Mesh(new THREE.BoxGeometry(40, 0.7, 20), this.concreteMat);
    bridgeSlab.position.set(0, -0.33, 47);
    bridgeSlab.receiveShadow = true;
    this.scene.add(bridgeSlab);

    const railMat = new THREE.MeshStandardMaterial({ color: 0x3b444e, roughness: 0.45, metalness: 0.65 });
    [-19.6, 19.6].forEach((x) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.15, 20), railMat);
      rail.position.set(x, 0.58, 47);
      rail.castShadow = true;
      this.scene.add(rail);
      this._addCollider3D(x - 0.35, x + 0.35, 0, 1.2, 37, 57, true);
    });
  }

  _buildStreetDetails() {
    // 1. リアルな枝＋透過葉クラスターのイチョウ並木（assets/tree.glb があれば自動差し替え）
    this._buildRealisticGinkgoTrees();

    // 2. 歩道沿いの白いガードレール（InstancedMesh）
    this._buildGuardrails();

    // 3. 街灯（InstancedMesh）
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x697480, roughness: 0.4, metalness: 0.7 });
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff8e1 });
    const polePositions = [];
    for (let z = -130; z <= 110; z += 26) {
      if (z > -68 && z < -46) continue;
      polePositions.push({ x: -16.2, z, side: 1 });
      polePositions.push({ x: 16.2, z, side: -1 });
    }
    const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.12, 7.6, 8), poleMat, polePositions.length);
    const arms = new THREE.InstancedMesh(new THREE.BoxGeometry(2.2, 0.09, 0.09), poleMat, polePositions.length);
    const lamps = new THREE.InstancedMesh(new THREE.BoxGeometry(0.55, 0.12, 0.25), lampMat, polePositions.length);
    const dummy = new THREE.Object3D();

    polePositions.forEach((p, idx) => {
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.position.set(p.x, 3.8, p.z);
      dummy.updateMatrix();
      poles.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(p.x + p.side * 1.05, 7.5, p.z);
      dummy.updateMatrix();
      arms.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(p.x + p.side * 2.0, 7.42, p.z);
      dummy.updateMatrix();
      lamps.setMatrixAt(idx, dummy.matrix);
    });
    this.scene.add(poles, arms, lamps);

    // 4. 日本の青看板と信号機
    this._addOverheadBlueSign(-11.2, -32, '難波・道頓堀', '↑  千日前', Math.PI);
    this._addOverheadBlueSign(11.2, 24, '心斎橋・本町', '↑  梅田', 0);
    this._addTrafficLight(10.8, -46, Math.PI);
    this._addTrafficLight(-10.8, 30, Math.PI);

    // 5. 詳細造形の停車車両（assets/car.glb, assets/truck.glb があれば自動差し替え）
    this._buildParkedVehicles();
  }

  _buildRealisticGinkgoTrees() {
    const treePos = [];
    for (let z = -140; z <= 110; z += 13) {
      if ((z > -72 && z < -44) || (z > 30 && z < 64)) continue;
      treePos.push({ x: -11.0, z });
      treePos.push({ x: 11.0, z });
    }

    const fallbackGroup = new THREE.Group();
    this.scene.add(fallbackGroup);

    const barkMat = new THREE.MeshStandardMaterial({
      map: createBarkTexture(), roughness: 0.92, metalness: 0.02
    });
    const leafTex = createGinkgoLeafTexture();
    const leafMat = new THREE.MeshStandardMaterial({
      map: leafTex,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.76,
      metalness: 0.0
    });
    const leafDepthMat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      map: leafTex,
      alphaTest: 0.42
    });

    const trunkGeo = new THREE.CylinderGeometry(0.13, 0.25, 3.8, 7);
    const branchGeo = new THREE.CylinderGeometry(0.055, 0.11, 2.3, 6);
    const cardGeo = new THREE.PlaneGeometry(2.75, 2.75);

    const cardsPerTree = 10;
    const branchesPerTree = 3;

    const trunks = new THREE.InstancedMesh(trunkGeo, barkMat, treePos.length);
    const branches = new THREE.InstancedMesh(branchGeo, barkMat, treePos.length * branchesPerTree);
    const leafCards = new THREE.InstancedMesh(cardGeo, leafMat, treePos.length * cardsPerTree);
    trunks.castShadow = true;
    branches.castShadow = true;
    leafCards.castShadow = true;
    leafCards.customDepthMaterial = leafDepthMat;

    const dummy = new THREE.Object3D();
    const cardLayout = [
      [0.0,  6.5,  0.0,  0.95, 0.2,  0.0],
      [0.0,  6.4,  0.0,  0.95, -0.2, 1.57],
      [-1.0, 5.4,  0.6,  1.05, 0.25, 0.5],
      [1.0,  5.5, -0.5,  1.02, -0.22, 1.2],
      [0.8,  5.2,  0.9,  1.00, 0.18, 2.1],
      [-0.9, 5.1, -0.8,  0.98, -0.18, 2.8],
      [-1.1, 4.2, -0.1,  0.90, 0.3,  0.9],
      [1.1,  4.3,  0.2,  0.90, -0.3, 2.4],
      [0.1,  4.4,  1.1,  0.88, 0.25, 0.1],
      [-0.1, 4.4, -1.1,  0.88, -0.25, 1.8]
    ];

    treePos.forEach((p, i) => {
      const seed = (i * 1.618) % 1;
      const treeScale = 0.90 + seed * 0.24;

      // 主幹
      dummy.position.set(p.x, 1.9 * treeScale, p.z);
      dummy.rotation.set(0, i * 1.1, 0);
      dummy.scale.set(treeScale, treeScale, treeScale);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      // 3方向に伸びる大枝
      for (let b = 0; b < branchesPerTree; b++) {
        const yaw = i * 0.9 + (b * Math.PI * 2) / branchesPerTree;
        const bx = p.x + Math.cos(yaw) * 0.55 * treeScale;
        const bz = p.z + Math.sin(yaw) * 0.55 * treeScale;
        dummy.position.set(bx, 3.65 * treeScale, bz);
        dummy.rotation.set(0.55, yaw, 0.25);
        dummy.scale.set(treeScale, treeScale, treeScale);
        dummy.updateMatrix();
        branches.setMatrixAt(i * branchesPerTree + b, dummy.matrix);
      }

      // 10枚の角度付き透過葉クラスター
      cardLayout.forEach(([ox, oy, oz, sc, rx, ry], k) => {
        dummy.position.set(
          p.x + ox * treeScale,
          oy * treeScale,
          p.z + oz * treeScale
        );
        dummy.rotation.set(rx, ry + i * 0.7, (k % 2 === 0 ? 1 : -1) * 0.14);
        const s = sc * treeScale;
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        leafCards.setMatrixAt(i * cardsPerTree + k, dummy.matrix);
      });
    });

    fallbackGroup.add(trunks, branches, leafCards);

    // assets/tree.glb が存在すれば自動で外部3D樹木モデルへ差し替え
    loadOptionalGLB('assets/tree.glb', 7.4, (glbTree) => {
      fallbackGroup.visible = false;
      treePos.forEach((p, i) => {
        const clone = glbTree.clone(true);
        const sc = 0.88 + ((i * 0.37) % 0.26);
        clone.position.set(p.x, 0.22, p.z);
        clone.rotation.y = i * 1.35;
        clone.scale.setScalar(sc);
        this.scene.add(clone);
      });
    });
  }

  _buildGuardrails() {
    const railSegments = [
      { x: -15.7, zStart: -140, zEnd: -73 },
      { x: -15.7, zStart: -43,  zEnd: -2 },
      { x: -15.7, zStart: 60,   zEnd: 108 },
      { x: 15.7,  zStart: -140, zEnd: -73 },
      { x: 15.7,  zStart: -43,  zEnd: 28 },
      { x: 15.7,  zStart: 60,   zEnd: 66 }
    ];

    const postCoords = [];
    const barConfigs = [];
    railSegments.forEach((seg) => {
      const len = seg.zEnd - seg.zStart;
      barConfigs.push({ x: seg.x, z: (seg.zStart + seg.zEnd) * 0.5, len });
      for (let z = seg.zStart; z <= seg.zEnd; z += 3.2) {
        postCoords.push({ x: seg.x, z });
      }
    });

    const whiteSteel = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0, roughness: 0.42, metalness: 0.35
    });
    const postGeo = new THREE.CylinderGeometry(0.038, 0.038, 0.88, 6);
    const posts = new THREE.InstancedMesh(postGeo, whiteSteel, postCoords.length);
    const dummy = new THREE.Object3D();

    postCoords.forEach((p, idx) => {
      dummy.position.set(p.x, 0.54, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      posts.setMatrixAt(idx, dummy.matrix);
    });
    this.scene.add(posts);

    barConfigs.forEach((b) => {
      [0.86, 0.56].forEach((y) => {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.10, b.len), whiteSteel);
        bar.position.set(b.x, y, b.z);
        bar.castShadow = true;
        this.scene.add(bar);
      });
    });
  }

  _addOverheadBlueSign(x, z, topText, bottomText, rotY) {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x7a8591, roughness: 0.4, metalness: 0.65 });
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    group.rotation.y = rotY;

    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 6.8, 8), poleMat);
    post.position.set(0, 3.4, 0);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 5.4, 8), poleMat);
    beam.rotation.z = Math.PI / 2;
    beam.position.set(2.5, 6.4, 0);

    const signMat = new THREE.MeshStandardMaterial({
      map: createRoadSignTexture(topText, bottomText), roughness: 0.35
    });
    const board = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.7, 0.12), signMat);
    board.position.set(3.4, 6.3, 0);

    group.add(post, beam, board);
    this.scene.add(group);
  }

  _addTrafficLight(x, z, rotY) {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x5c6670, roughness: 0.45, metalness: 0.6 });
    const boxMat = new THREE.MeshStandardMaterial({ color: 0x24292f, roughness: 0.5 });
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    group.rotation.y = rotY;

    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 5.8, 8), poleMat);
    post.position.y = 2.9;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.08, 0.08), poleMat);
    arm.position.set(-1.7, 5.5, 0);
    const housing = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.42, 0.25), boxMat);
    housing.position.set(-2.6, 5.5, 0);

    const colors = [0x22c55e, 0x333333, 0x333333];
    colors.forEach((col, i) => {
      const lamp = new THREE.Mesh(
        new THREE.CircleGeometry(0.12, 12),
        new THREE.MeshBasicMaterial({ color: col })
      );
      lamp.position.set(-2.98 + i * 0.38, 5.5, 0.13);
      group.add(lamp);
    });

    group.add(post, arm, housing);
    this.scene.add(group);
  }

  _buildParkedVehicles() {
    const specs = [
      { x: -13.8, z: -22, rotY: Math.PI, color: 0x2b5c8f, type: 'sedan' },
      { x: -13.8, z: -11, rotY: Math.PI, color: 0xe6a119, type: 'dump' },
      { x:  13.8, z: -28, rotY: 0,       color: 0xe2e8f0, type: 'van' },
      { x:  13.8, z:  12, rotY: 0,       color: 0x374151, type: 'sedan' },
      { x: -13.8, z:  74, rotY: Math.PI, color: 0xd97706, type: 'dump' }
    ];

    const carSlots = [];
    const truckSlots = [];

    specs.forEach((sp) => {
      const g = this._createDetailedVehicleMesh(sp.type, sp.color);
      g.position.set(sp.x, 0, sp.z);
      g.rotation.y = sp.rotY;
      this.scene.add(g);

      this._addCollider3D(sp.x - 1.25, sp.x + 1.25, 0, 2.5, sp.z - 2.7, sp.z + 2.7, true);

      if (sp.type === 'dump') {
        truckSlots.push({ spec: sp, fallback: g });
      } else {
        carSlots.push({ spec: sp, fallback: g });
      }
    });

    // assets/car.glb・assets/truck.glb が存在すれば自動で差し替え
    loadOptionalGLB('assets/car.glb', 1.55, (glbCar) => {
      carSlots.forEach(({ spec, fallback }) => {
        fallback.visible = false;
        const clone = glbCar.clone(true);
        clone.position.set(spec.x, 0.02, spec.z);
        clone.rotation.y = spec.rotY;
        this.scene.add(clone);
      });
    });

    loadOptionalGLB('assets/truck.glb', 2.35, (glbTruck) => {
      truckSlots.forEach(({ spec, fallback }) => {
        fallback.visible = false;
        const clone = glbTruck.clone(true);
        clone.position.set(spec.x, 0.02, spec.z);
        clone.rotation.y = spec.rotY;
        this.scene.add(clone);
      });
    });
  }

  _createDetailedVehicleMesh(type, colorHex) {
    const g = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.34, metalness: 0.38 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x1d2d3d, roughness: 0.12, metalness: 0.72 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x1f242a, roughness: 0.75 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.3, metalness: 0.8 });
    const headLightMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
    const tailLightMat = new THREE.MeshBasicMaterial({ color: 0xdc2626 });

    if (type === 'dump') {
      // 工事用2tダンプトラック
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.35, 5.1), trimMat);
      chassis.position.set(0, 0.56, 0.1);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(1.96, 1.55, 1.65), bodyMat);
      cab.position.set(0, 1.48, -1.62);
      cab.castShadow = true;
      const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.68, 0.08), glassMat);
      windshield.position.set(0, 1.72, -2.44);
      const grille = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.35, 0.08), trimMat);
      grille.position.set(0, 1.02, -2.44);

      const bedMat = new THREE.MeshStandardMaterial({ color: 0x5c6670, roughness: 0.62, metalness: 0.45 });
      const bedFloor = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.22, 3.25), bedMat);
      bedFloor.position.set(0, 0.88, 0.98);
      const bedFront = new THREE.Mesh(new THREE.BoxGeometry(2.04, 1.15, 0.14), bedMat);
      bedFront.position.set(0, 1.46, -0.58);
      const bedBack = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.68, 0.12), bedMat);
      bedBack.position.set(0, 1.24, 2.55);
      [-0.96, 0.96].forEach((sx) => {
        const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.68, 3.25), bedMat);
        sideWall.position.set(sx, 1.24, 0.98);
        sideWall.castShadow = true;
        g.add(sideWall);
      });
      g.add(chassis, cab, windshield, grille, bedFloor, bedFront, bedBack);

      // ヘッドライト・テールライト
      [-0.72, 0.72].forEach((lx) => {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.06), headLightMat);
        hl.position.set(lx, 0.92, -2.46);
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.06), tailLightMat);
        tl.position.set(lx, 0.72, 2.66);
        g.add(hl, tl);
      });
    } else if (type === 'van') {
      // 白の商用ワンボックスバン
      const lower = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.88, 4.55), bodyMat);
      lower.position.set(0, 0.80, 0);
      lower.castShadow = true;
      const upper = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.76, 4.20), bodyMat);
      upper.position.set(0, 1.56, 0.10);
      upper.castShadow = true;
      const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(1.77, 0.52, 3.70), glassMat);
      sideGlass.position.set(0, 1.54, 0.14);
      const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.58, 0.08), glassMat);
      frontGlass.position.set(0, 1.54, -2.02);
      frontGlass.rotation.x = 0.22;
      const fBumper = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.28, 0.16), trimMat);
      fBumper.position.set(0, 0.44, -2.26);
      const rBumper = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.28, 0.16), trimMat);
      rBumper.position.set(0, 0.44, 2.26);
      g.add(lower, upper, sideGlass, frontGlass, fBumper, rBumper);

      [-0.66, 0.66].forEach((lx) => {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.16, 0.06), headLightMat);
        hl.position.set(lx, 0.84, -2.29);
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.34, 0.06), tailLightMat);
        tl.position.set(lx, 0.94, 2.29);
        g.add(hl, tl);
      });
    } else {
      // セダン乗用車
      const lower = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.64, 4.45), bodyMat);
      lower.position.set(0, 0.66, 0);
      lower.castShadow = true;
      const roof = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.56, 2.15), bodyMat);
      roof.position.set(0, 1.24, 0.15);
      roof.castShadow = true;
      const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(1.60, 0.42, 1.85), glassMat);
      sideGlass.position.set(0, 1.22, 0.15);
      const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.52, 0.08), glassMat);
      frontGlass.position.set(0, 1.18, -0.96);
      frontGlass.rotation.x = 0.48;
      const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.48, 0.08), glassMat);
      rearGlass.position.set(0, 1.18, 1.26);
      rearGlass.rotation.x = -0.45;
      const fBumper = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.24, 0.14), trimMat);
      fBumper.position.set(0, 0.40, -2.22);
      const rBumper = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.24, 0.14), trimMat);
      rBumper.position.set(0, 0.40, 2.22);
      g.add(lower, roof, sideGlass, frontGlass, rearGlass, fBumper, rBumper);

      [-0.66, 0.66].forEach((lx) => {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.06), headLightMat);
        hl.position.set(lx, 0.72, -2.24);
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.06), tailLightMat);
        tl.position.set(lx, 0.74, 2.24);
        g.add(hl, tl);
      });
    }

    // 4輪タイヤ＋シルバーホイール
    const wheelR = type === 'dump' ? 0.42 : 0.35;
    const wheelGeo = new THREE.CylinderGeometry(wheelR, wheelR, 0.24, 14);
    wheelGeo.rotateZ(Math.PI / 2);
    const hubGeo = new THREE.CylinderGeometry(wheelR * 0.55, wheelR * 0.55, 0.26, 10);
    hubGeo.rotateZ(Math.PI / 2);

    const zOffsets = type === 'dump' ? [-1.52, 1.48] : [-1.35, 1.35];
    const xOffset = type === 'dump' ? 0.94 : 0.88;
    zOffsets.forEach((tz) => {
      [-xOffset, xOffset].forEach((tx) => {
        const tire = new THREE.Mesh(wheelGeo, trimMat);
        tire.position.set(tx, wheelR, tz);
        const hub = new THREE.Mesh(hubGeo, rimMat);
        hub.position.set(tx, wheelR, tz);
        g.add(tire, hub);
      });
    });

    return g;
  }

  _getBuildingFacade(slot, w, h) {
    const repX = Math.max(1, Math.round(w / 9));
    const repY = Math.max(1, Math.round(h / 11));
    if (slot === 1) {
      return createFacadeMaterial(1, repX, repY, '#3a4d61', '#5a8ab0', 6, 7, 'glass');
    }
    if (slot === 2) {
      return createFacadeMaterial(2, repX, repY, '#9aa2ab', '#3a556e', 5, 6, 'office');
    }
    return createFacadeMaterial(3, repX, repY, '#8f8479', '#344c63', 5, 6, 'office');
  }

  _buildCityBuildings() {
    const shops = [
      new THREE.MeshStandardMaterial({ map: createShopfrontTexture('#1d4ed8'), roughness: 0.35 }),
      new THREE.MeshStandardMaterial({ map: createShopfrontTexture('#991b1b'), roughness: 0.35 }),
      new THREE.MeshStandardMaterial({ map: createShopfrontTexture('#0f766e'), roughness: 0.35 }),
      new THREE.MeshStandardMaterial({ map: createShopfrontTexture('#374151'), roughness: 0.35 })
    ];
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x6f7782, roughness: 0.8 });

    const westBlocks = [
      { x: -32, z: -124, w: 20, h: 36, d: 22, slot: 1, s: 0 },
      { x: -32, z: -98,  w: 20, h: 30, d: 22, slot: 2, s: 3 },
      { x: -32, z: -76,  w: 20, h: 42, d: 18, slot: 3, s: 1 },
      { x: -32, z: -34,  w: 20, h: 32, d: 22, slot: 1, s: 2 },
      { x: -32, z: -12,  w: 20, h: 26, d: 18, slot: 2, s: 0 },
      { x: -56, z: 16,   w: 18, h: 34, d: 34, slot: 1, s: 3 },
      { x: -32, z: 72,   w: 20, h: 28, d: 22, slot: 3, s: 1 },
      { x: -32, z: 98,   w: 20, h: 36, d: 24, slot: 2, s: 0 },
      { x: -32, z: 146,  w: 22, h: 38, d: 22, slot: 1, s: 3 }
    ];

    const eastBlocks = [
      { x: 32, z: -124, w: 20, h: 40, d: 22, slot: 2, s: 2 },
      { x: 32, z: -98,  w: 20, h: 34, d: 22, slot: 1, s: 0 },
      { x: 32, z: -76,  w: 20, h: 28, d: 18, slot: 3, s: 1 },
      { x: 32, z: -34,  w: 20, h: 38, d: 22, slot: 2, s: 3 },
      { x: 32, z: -8,   w: 20, h: 30, d: 22, slot: 1, s: 0 },
      { x: 32, z: 20,   w: 20, h: 24, d: 24, slot: 3, s: 1 },
      { x: 58, z: 90,   w: 18, h: 32, d: 42, slot: 2, s: 2 },
      { x: 32, z: 146,  w: 22, h: 42, d: 22, slot: 1, s: 1 }
    ];

    [...westBlocks, ...eastBlocks].forEach((b) => {
      const fMat = this._getBuildingFacade(b.slot, b.w, b.h);
      this._addLayeredBuilding(b.x, b.z, b.w, b.h, b.d, fMat, shops[b.s], roofMat, true);
    });

    const riverBuildings = [
      { x: 52,  z: 28, w: 14, h: 22, d: 14, slot: 3, s: 1 },
      { x: 68,  z: 28, w: 14, h: 26, d: 14, slot: 2, s: 0 },
      { x: 52,  z: 66, w: 14, h: 24, d: 14, slot: 2, s: 1 },
      { x: 68,  z: 66, w: 14, h: 28, d: 14, slot: 1, s: 2 },
      { x: -52, z: 66, w: 16, h: 26, d: 14, slot: 3, s: 1 }
    ];
    riverBuildings.forEach((b) => {
      const fMat = this._getBuildingFacade(b.slot, b.w, b.h);
      this._addLayeredBuilding(b.x, b.z, b.w, b.h, b.d, fMat, shops[b.s], roofMat, true);
    });

    const signs = [
      { x: 21.8, y: 12.5, z: 24, w: 0.4, h: 7.5, d: 3.6, bg: '#c81e1e', ac: '#fbbf24', txt: '道頓堀', v: true },
      { x: 21.8, y: 11.0, z: 15, w: 0.4, h: 6.2, d: 3.2, bg: '#1d4ed8', ac: '#38bdf8', txt: '大阪名物', v: true },
      { x: 21.8, y: 9.5,  z: 30, w: 0.4, h: 5.5, d: 3.2, bg: '#d97706', ac: '#fef08a', txt: 'たこ焼', v: true },
      { x: 30.0, y: 14.5, z: 32.5, w: 9.2, h: 4.5, d: 0.4, bg: '#b91c1c', ac: '#f59e0b', txt: '道頓堀', v: false },
      { x: 46.0, y: 13.0, z: 35.5, w: 8.6, h: 4.2, d: 0.4, bg: '#047857', ac: '#fde047', txt: '浪速一番', v: false },
      { x: -21.8, y: 12.0, z: 66, w: 0.4, h: 7.2, d: 3.4, bg: '#991b1b', ac: '#fbbf24', txt: '難波中央', v: true },
      { x: -21.8, y: 10.5, z: 75, w: 0.4, h: 6.0, d: 3.2, bg: '#0369a1', ac: '#7dd3fc', txt: '心斎橋', v: true }
    ];
    signs.forEach((sg) => {
      const mat = new THREE.MeshStandardMaterial({
        map: createSignboardTexture(sg.bg, sg.ac, sg.txt, sg.v),
        roughness: 0.3,
        emissive: new THREE.Color(sg.bg),
        emissiveIntensity: 0.12
      });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(sg.w, sg.h, sg.d), mat);
      mesh.position.set(sg.x, sg.y, sg.z);
      this.scene.add(mesh);
    });
  }

  _buildDotonboriSite() {
    const fenceMat = new THREE.MeshStandardMaterial({
      map: createFenceTexture(8), roughness: 0.65
    });
    const fenceShortMat = new THREE.MeshStandardMaterial({
      map: createFenceTexture(4), roughness: 0.65
    });

    const fenceNorth = new THREE.Mesh(new THREE.BoxGeometry(26, 2.6, 0.25), fenceMat);
    fenceNorth.position.set(-32, 1.3, 0.5);
    fenceNorth.castShadow = true;
    this.scene.add(fenceNorth);
    this._addCollider3D(-45, -19, 0, 2.6, 0.2, 0.8, true);

    const fenceWest = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.6, 35), fenceMat);
    fenceWest.position.set(-45, 1.3, 18);
    fenceWest.castShadow = true;
    this.scene.add(fenceWest);
    this._addCollider3D(-45.3, -44.7, 0, 2.6, 0.5, 35.5, true);

    const fenceEast = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.6, 16), fenceShortMat);
    fenceEast.position.set(-16.2, 1.3, 27.5);
    fenceEast.castShadow = true;
    this.scene.add(fenceEast);
    this._addCollider3D(-16.5, -15.9, 0, 2.6, 19.5, 35.5, true);

    // 工事ゲート脇の案内立て看板
    const noticeMat = new THREE.MeshStandardMaterial({
      map: createWorkNoticeTexture(), roughness: 0.45
    });
    const noticeBoard = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.65, 0.08), noticeMat);
    noticeBoard.position.set(-15.5, 0.95, 19.6);
    noticeBoard.rotation.y = Math.PI * 0.22;
    noticeBoard.castShadow = true;
    this.scene.add(noticeBoard);

    this._addTrafficCones([
      [-16.4, 3.0], [-16.4, 17.5], [-20.0, 1.6], [-38.0, 35.0]
    ]);

    this._createParkingZone('dotonbori', -26, 17, Math.PI * 0.9);

    const bx = -28;
    const bz = 31;
    const bh = 4.2;
    const bridgeDeck = new THREE.Mesh(new THREE.BoxGeometry(10, 0.55, 7.5), this.concreteMat);
    bridgeDeck.position.set(bx, bh - 0.28, bz);
    bridgeDeck.castShadow = true;
    bridgeDeck.receiveShadow = true;
    this.scene.add(bridgeDeck);

    const pierMat = new THREE.MeshStandardMaterial({ color: 0x5c646d, roughness: 0.85 });
    [[-4.0, -2.8], [4.0, -2.8], [-4.0, 2.8], [4.0, 2.8]].forEach(([dx, dz]) => {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(0.8, bh, 0.8), pierMat);
      pier.position.set(bx + dx, bh * 0.5, bz + dz);
      pier.castShadow = true;
      this.scene.add(pier);
    });
    this.platforms.push({ x: bx, z: bz, halfW: 5.0, halfD: 3.75, topY: bh });
    this._addCollider3D(bx - 5.0, bx + 5.0, 0, bh, bz - 3.75, bz + 3.75, true);

    this._createTargetZone('dotonbori', 'doton_steel', -28, bh, 31, 7.2, 3.6, 0xf0b429);
    this._createTargetZone('dotonbori', 'doton_sign', -37, 0, 21, 4.4, 6.2, 0x38bdf8);

    this._addCargo({
      name: '橋梁鉄骨',
      areaId: 'dotonbori',
      tag: 'doton_steel',
      pairColor: 0xf0b429,
      isMissionCargo: true,
      mass: 4.8,
      size: new THREE.Vector3(5.8, 1.1, 1.5),
      pos: new THREE.Vector3(-35, 0.55, 10),
      material: new THREE.MeshStandardMaterial({
        map: createMetalTexture('#3d6282'), roughness: 0.4, metalness: 0.72
      })
    });

    this._addCargo({
      name: '道頓堀看板枠',
      areaId: 'dotonbori',
      tag: 'doton_sign',
      pairColor: 0x38bdf8,
      isMissionCargo: true,
      mass: 3.2,
      size: new THREE.Vector3(1.4, 2.6, 5.0),
      pos: new THREE.Vector3(-23, 1.3, 28),
      material: new THREE.MeshStandardMaterial({
        map: createSignboardTexture('#b91c1c', '#f59e0b', '大阪施工', false),
        roughness: 0.4
      })
    });
  }

  _buildNambaYard() {
    const fenceMat = new THREE.MeshStandardMaterial({
      map: createFenceTexture(8), roughness: 0.65
    });

    const fenceSouth = new THREE.Mesh(new THREE.BoxGeometry(30, 2.6, 0.25), fenceMat);
    fenceSouth.position.set(32, 1.3, 111.5);
    fenceSouth.castShadow = true;
    this.scene.add(fenceSouth);
    this._addCollider3D(17, 47, 0, 2.6, 111.2, 111.8, true);

    const fenceEast = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.6, 42), fenceMat);
    fenceEast.position.set(47, 1.3, 90);
    fenceEast.castShadow = true;
    this.scene.add(fenceEast);
    this._addCollider3D(46.7, 47.3, 0, 2.6, 69, 111, true);

    this._addTrafficCones([
      [16.5, 72], [16.5, 92], [16.5, 109]
    ]);

    this._createParkingZone('namba', 27, 89, -Math.PI / 2);

    const tx = 29;
    const tz = 76;
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x262c34, roughness: 0.6, metalness: 0.5 });
    const cabMat = new THREE.MeshStandardMaterial({ color: 0xd8dee4, roughness: 0.35, metalness: 0.25 });

    const bed = new THREE.Mesh(new THREE.BoxGeometry(11.8, 0.45, 3.2), darkMat);
    bed.position.set(tx, 1.38, tz);
    bed.castShadow = true;
    bed.receiveShadow = true;
    this.scene.add(bed);

    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.7, 2.7), cabMat);
    cab.position.set(tx + 7.2, 1.65, tz);
    cab.castShadow = true;
    this.scene.add(cab);
    this._addCollider3D(tx - 6.0, tx + 8.6, 0, 2.8, tz - 1.8, tz + 1.8, true);
    this.platforms.push({ x: tx, z: tz, halfW: 5.9, halfD: 1.7, topY: 1.6 });

    this._createTargetZone('namba', 'namba_red', 24, 0, 101, 6.4, 3.6, 0xf0b429);
    this._createTargetZone('namba', 'namba_blue', 36, 0, 100, 6.4, 3.6, 0x38bdf8);

    const redCont = createContainerTextures('#992b24');
    this._addCargo({
      name: '赤コンテナ',
      areaId: 'namba',
      tag: 'namba_red',
      pairColor: 0xf0b429,
      isMissionCargo: true,
      mass: 6.2,
      size: new THREE.Vector3(5.2, 2.4, 2.4),
      pos: new THREE.Vector3(tx - 2.8, 1.6 + 1.2, tz),
      material: new THREE.MeshStandardMaterial({
        map: redCont.map, bumpMap: redCont.bumpMap, bumpScale: 0.06, roughness: 0.58, metalness: 0.3
      })
    });

    const blueCont = createContainerTextures('#1f4d78');
    this._addCargo({
      name: '青コンテナ',
      areaId: 'namba',
      tag: 'namba_blue',
      pairColor: 0x38bdf8,
      isMissionCargo: true,
      mass: 6.0,
      size: new THREE.Vector3(5.2, 2.4, 2.4),
      pos: new THREE.Vector3(tx + 2.8, 1.6 + 1.2, tz),
      material: new THREE.MeshStandardMaterial({
        map: blueCont.map, bumpMap: blueCont.bumpMap, bumpScale: 0.06, roughness: 0.58, metalness: 0.3
      })
    });

    for (let i = 0; i < 2; i++) {
      this._addCargo({
        name: `予備ブロック${i + 1}`,
        areaId: 'namba',
        tag: `namba_free_${i}`,
        pairColor: 0x94a3b8,
        isMissionCargo: false,
        mass: 3.0,
        size: new THREE.Vector3(2.2, 1.5, 2.2),
        pos: new THREE.Vector3(41, 0.75, 86 + i * 3.6),
        material: this.concreteMat.clone()
      });
    }
  }

  _addTrafficCones(coords) {
    const coneGeo = new THREE.ConeGeometry(0.22, 0.72, 10);
    const coneMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.55 });
    const baseGeo = new THREE.BoxGeometry(0.46, 0.06, 0.46);
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x1e242b, roughness: 0.85 });

    coords.forEach(([x, z]) => {
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.position.set(x, 0.38, z);
      cone.castShadow = true;
      const base = new THREE.Mesh(baseGeo, baseMat);
      base.position.set(x, 0.03, z);
      this.scene.add(cone, base);
    });
  }

  _buildDistantSkylineAndTsutenkaku() {
    const skyMat = new THREE.MeshStandardMaterial({ color: 0x6f8499, roughness: 0.85 });
    const count = 48;
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    const skyline = new THREE.InstancedMesh(boxGeo, skyMat, count);
    const dummy = new THREE.Object3D();

    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const radius = 195 + (i % 3) * 18;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const isSouthAxis = Math.abs(x) < 26 && z > 120;
      const h = isSouthAxis ? 18 : 34 + ((i * 19) % 48);
      const w = 18 + ((i * 7) % 16);
      const d = 18 + ((i * 11) % 14);

      dummy.position.set(x, h * 0.5, z);
      dummy.scale.set(w, h, d);
      dummy.rotation.y = (i % 4) * 0.15;
      dummy.updateMatrix();
      skyline.setMatrixAt(i, dummy.matrix);
    }
    this.scene.add(skyline);

    const tower = new THREE.Group();
    tower.position.set(6, 0, 205);
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xbec8d4, roughness: 0.45, metalness: 0.55 });
    const accentMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, emissive: 0x1d4ed8, emissiveIntensity: 0.25 });

    const legs = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 9.2, 24, 4), steelMat);
    legs.position.y = 12;
    legs.rotation.y = Math.PI / 4;
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(6.0, 42, 6.0), steelMat);
    shaft.position.y = 44;
    const obs = new THREE.Mesh(new THREE.BoxGeometry(11.5, 9.5, 11.5), accentMat);
    obs.position.y = 68;
    const topDeck = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.4, 8, 8), steelMat);
    topDeck.position.y = 77;
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 1.8, 20, 8), steelMat);
    spire.position.y = 90;

    tower.add(legs, shaft, obs, topDeck, spire);
    this.scene.add(tower);
  }

  _createParkingZone(areaId, x, z, rotationY = 0) {
    const mat = new THREE.MeshBasicMaterial({
      map: this.parkingTex, color: 0xffffff, transparent: true, opacity: 0.92
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 8.8), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = rotationY;
    mesh.position.set(x, 0.045, z);
    this.scene.add(mesh);

    this.parkingZones.push({ areaId, x, z, radius: 4.5, mat, occupied: false });
  }

  _createTargetZone(areaId, cargoTag, x, y, z, w, d, colorHex) {
    const group = new THREE.Group();
    group.position.set(x, y + 0.05, z);

    const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.88 });
    const t = 0.34;
    const top = new THREE.Mesh(new THREE.PlaneGeometry(w, t), mat);
    top.position.z = -d / 2;
    const bottom = new THREE.Mesh(new THREE.PlaneGeometry(w, t), mat);
    bottom.position.z = d / 2;
    const left = new THREE.Mesh(new THREE.PlaneGeometry(t, d), mat);
    left.position.x = -w / 2;
    const right = new THREE.Mesh(new THREE.PlaneGeometry(t, d), mat);
    right.position.x = w / 2;

    const fillMat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.18 });
    const fill = new THREE.Mesh(new THREE.PlaneGeometry(w - t, d - t), fillMat);
    fill.rotation.x = -Math.PI / 2;
    group.add(fill);

    [top, bottom, left, right].forEach((m) => {
      m.rotation.x = -Math.PI / 2;
      group.add(m);
    });

    this.scene.add(group);
    this.zones.push({
      areaId, cargoTag, x, y, z, w, d, mat, fillMat, baseColor: colorHex, completed: false
    });
  }

  _addCargo({ name, areaId, tag, pairColor, isMissionCargo, mass, size, pos, material }) {
    const group = new THREE.Group();
    group.position.copy(pos);

    const body = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), material);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    const bandMat = new THREE.MeshStandardMaterial({
      color: pairColor, emissive: pairColor,
      emissiveIntensity: isMissionCargo ? 0.32 : 0.08, roughness: 0.35
    });
    const band = new THREE.Mesh(new THREE.BoxGeometry(size.x + 0.08, 0.22, size.z + 0.08), bandMat);
    band.position.y = size.y * 0.5 - 0.14;
    group.add(band);

    const ringMat = new THREE.MeshStandardMaterial({
      color: pairColor, emissive: pairColor, emissiveIntensity: 0.4, roughness: 0.25, metalness: 0.5
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.085, 10, 18), ringMat);
    ring.position.set(0, size.y * 0.5 + 0.3, 0);
    group.add(ring);

    this.scene.add(group);

    let isCandidate = false;
    const cargoObj = {
      name, areaId, tag, pairColor, isMissionCargo,
      completed: false, mass, size,
      initialPos: pos.clone(),
      mesh: group,
      bodyMat: material,
      bandMat,
      vel: new THREE.Vector3(),
      attached: false,
      lastImpactSpeed: 0,
      setHighlight: (active) => {
        isCandidate = active;
        if (active) {
          ringMat.color.setHex(0x4ade80);
          ringMat.emissive.setHex(0x22c55e);
          ringMat.emissiveIntensity = 1.0;
        } else {
          const c = cargoObj.completed ? 0x22c55e : pairColor;
          ringMat.color.setHex(c);
          ringMat.emissive.setHex(c);
          ringMat.emissiveIntensity = cargoObj.completed ? 0.35 : 0.4;
        }
      },
      updatePulse: (pulseVal) => {
        if (isCandidate) return;
        if (cargoObj.completed) {
          ringMat.color.setHex(0x22c55e);
          ringMat.emissive.setHex(0x22c55e);
          ringMat.emissiveIntensity = 0.3;
          bandMat.color.setHex(0x22c55e);
          bandMat.emissive.setHex(0x22c55e);
          bandMat.emissiveIntensity = 0.2;
        } else {
          ringMat.color.setHex(pairColor);
          ringMat.emissive.setHex(pairColor);
          ringMat.emissiveIntensity = 0.25 + pulseVal * 0.95;
          bandMat.color.setHex(pairColor);
          bandMat.emissive.setHex(pairColor);
          bandMat.emissiveIntensity = 0.18 + pulseVal * 0.42;
        }
      }
    };

    this.cargos.push(cargoObj);
  }

  getAreaAt(x, z) {
    if (x < -14 && z > -4 && z < 38) return 'dotonbori';
    if (x > 14 && z > 64 && z < 114) return 'namba';
    return 'midosuji';
  }

  getAreaName(areaId) {
    return this.spawnPoints[areaId]?.name || '御堂筋(心斎橋)';
  }

  getSpawnPoint(areaId) {
    return this.spawnPoints[areaId] || this.spawnPoints.midosuji;
  }

  getWindAt(x, z, time) {
    if (z > 4 && z < 66) {
      const speed = 5.4 + Math.sin(time * 0.65) * 2.4 + Math.cos(time * 1.3) * 0.8;
      return { wx: speed * 0.88, wz: speed * 0.46, speed };
    }
    return { wx: 0, wz: 0, speed: 0 };
  }

  resolveDriveCollision(x, z, radius = 2.3) {
    let nx = THREE.MathUtils.clamp(x, -110, 110);
    let nz = THREE.MathUtils.clamp(z, -145, 145);
    let hit = (nx !== x || nz !== z);

    for (const c of this.colliders3D) {
      if (nx + radius > c.minX && nx - radius < c.maxX &&
          nz + radius > c.minZ && nz - radius < c.maxZ) {
        hit = true;
        const dxLeft = Math.abs((nx + radius) - c.minX);
        const dxRight = Math.abs(c.maxX - (nx - radius));
        const dzTop = Math.abs((nz + radius) - c.minZ);
        const dzBottom = Math.abs(c.maxZ - (nz - radius));
        const minPen = Math.min(dxLeft, dxRight, dzTop, dzBottom);
        if (minPen === dxLeft) nx = c.minX - radius;
        else if (minPen === dxRight) nx = c.maxX + radius;
        else if (minPen === dzTop) nz = c.minZ - radius;
        else nz = c.maxZ + radius;
      }
    }
    return { x: nx, z: nz, hit };
  }

  checkSegmentBuildingCollision(pStart, pEnd, margin = 0.45) {
    const steps = 14;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const px = pStart.x + (pEnd.x - pStart.x) * t;
      const py = pStart.y + (pEnd.y - pStart.y) * t;
      const pz = pStart.z + (pEnd.z - pStart.z) * t;
      for (const c of this.colliders3D) {
        if (c.driveOnly) continue;
        if (px + margin > c.minX && px - margin < c.maxX &&
            py + margin > c.minY && py - margin < c.maxY &&
            pz + margin > c.minZ && pz - margin < c.maxZ) {
          return true;
        }
      }
    }
    return false;
  }

  resolveCargoBuildingCollision(pos, halfX, halfY, halfZ) {
    let hit = false;
    for (const c of this.colliders3D) {
      if (c.driveOnly) continue;
      if (pos.y + halfY <= c.minY || pos.y - halfY >= c.maxY) continue;

      if (pos.x + halfX > c.minX && pos.x - halfX < c.maxX &&
          pos.z + halfZ > c.minZ && pos.z - halfZ < c.maxZ) {
        hit = true;
        const dxLeft = Math.abs((pos.x + halfX) - c.minX);
        const dxRight = Math.abs(c.maxX - (pos.x - halfX));
        const dzTop = Math.abs((pos.z + halfZ) - c.minZ);
        const dzBottom = Math.abs(c.maxZ - (pos.z - halfZ));
        const minPen = Math.min(dxLeft, dxRight, dzTop, dzBottom);
        if (minPen === dxLeft) pos.x = c.minX - halfX;
        else if (minPen === dxRight) pos.x = c.maxX + halfX;
        else if (minPen === dzTop) pos.z = c.minZ - halfZ;
        else pos.z = c.maxZ + halfZ;
      }
    }
    return hit;
  }

  getSupportHeight(x, z, ignoreCargo) {
    let maxH = 0;
    for (const p of this.platforms) {
      if (Math.abs(x - p.x) < p.halfW && Math.abs(z - p.z) < p.halfD) {
        if (p.topY > maxH) maxH = p.topY;
      }
    }
    for (const c of this.cargos) {
      if (c === ignoreCargo || c.attached) continue;
      const dx = Math.abs(x - c.mesh.position.x);
      const dz = Math.abs(z - c.mesh.position.z);
      const rad = Math.max(c.size.x, c.size.z) * 0.48;
      if (dx < rad && dz < rad) {
        const top = c.mesh.position.y + c.size.y * 0.5;
        if (top > maxH) maxH = top;
      }
    }
    return maxH;
  }

  updateMissions(dt, currentArea, mode, attachedCargo, notify) {
    const namba = this.missions.namba;
    if (currentArea === 'namba' && !namba.cleared && !namba.failed) {
      if (!namba.timerActive && (mode === 'work' || attachedCargo)) {
        namba.timerActive = true;
      }
      if (namba.timerActive) {
        namba.timeLeft = Math.max(0, namba.timeLeft - dt);
        if (namba.timeLeft <= 0) {
          namba.failed = true;
          namba.timerActive = false;
          notify('時間切れ：戻すボタンで再挑戦できます', false);
        }
      }
    }

    const counts = { dotonbori: 0, namba: 0 };

    for (const z of this.zones) {
      const cargo = this.cargos.find((c) => c.tag === z.cargoTag);
      if (!cargo || cargo.attached) {
        z.completed = false;
        if (cargo) cargo.completed = false;
        continue;
      }

      const cx = cargo.mesh.position.x;
      const cz = cargo.mesh.position.z;
      const bottomY = cargo.mesh.position.y - cargo.size.y * 0.5;
      const inXY = Math.abs(cx - z.x) < z.w * 0.55 && Math.abs(cz - z.z) < z.d * 0.55;
      const onSurface = Math.abs(bottomY - z.y) < 0.5 && cargo.vel.lengthSq() < 0.04;

      if (inXY && onSurface) {
        z.completed = true;
        cargo.completed = true;
        counts[z.areaId]++;
      } else {
        z.completed = false;
        cargo.completed = false;
      }
    }

    ['dotonbori', 'namba'].forEach((areaId) => {
      const m = this.missions[areaId];
      m.done = counts[areaId];
      if (!m.cleared && m.done >= m.total && !(areaId === 'namba' && m.failed)) {
        m.cleared = true;
        if (areaId === 'namba') m.timerActive = false;
        notify(`${m.title} クリア！`, true);
      }
    });
  }

  resetAreaCargos(areaId) {
    for (const c of this.cargos) {
      if (c.areaId === areaId) {
        c.attached = false;
        c.completed = false;
        c.mesh.position.copy(c.initialPos);
        c.mesh.rotation.set(0, 0, 0);
        c.vel.set(0, 0, 0);
        c.lastImpactSpeed = 0;
      }
    }
    const m = this.missions[areaId];
    if (m) {
      m.done = 0;
      m.cleared = false;
      if (areaId === 'namba') {
        m.timerActive = false;
        m.timeLeft = 120.0;
        m.failed = false;
      }
    }
  }
}
