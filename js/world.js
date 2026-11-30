import * as THREE from 'three';
import {
  createAsphaltMaterial,
  createConcreteMaterial,
  createRoadTexture,
  createCrosswalkTexture,
  createSidewalkTexture,
  createBuildingFacadeTexture,
  createShopfrontTexture,
  createFenceTexture,
  createRoadSignTexture,
  createWaterTexture,
  createSignboardTexture,
  createParkingMarkingTexture,
  createContainerTextures,
  createHazardTexture,
  createMetalTexture
} from './textures.js?v=5';

export class OsakaCityWorld {
  constructor(scene) {
    this.scene = scene;
    this.cargos = [];
    this.zones = [];
    this.parkingZones = [];
    this.platforms = [];
    this.colliders3D = []; // 3D衝突データ（走行・ブーム・吊り荷すべてに適用）
    this.waterMeshes = [];
    this.envTime = 0;

    this.parkingTex = createParkingMarkingTexture();

    // 課題状態（心斎橋〜道頓堀・難波 南区画）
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

    // 方位統一：北 = -Z（梅田・心斎橋）、南 = +Z（道頓堀・難波・通天閣）
    // heading: 0 = 北向き(-Z), Math.PI = 南向き(+Z), -Math.PI/2 = 東向き(+X), Math.PI/2 = 西向き(-X)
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
    this.scene.fog = new THREE.FogExp2(0xc9e0f2, 0.0022);

    const hemi = new THREE.HemisphereLight(0xf0f7ff, 0x5c646d, 0.85);
    this.scene.add(hemi);

    // 快晴昼間の太陽（やや南西からの斜光でビルと並木の立体感を演出）
    this.sun = new THREE.DirectionalLight(0xfffaf0, 2.35);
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

  // フックカメラ描画時のみ吊り荷を半透明にして床とターゲット枠を透視可能にする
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

  // 3層構造ビル（1階明るい店舗＋中層外壁＋屋上塔屋・室外機・パラペット）
  _addLayeredBuilding(x, z, w, h, d, facadeMat, shopMat, roofMat, registerCollider = true) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const shopH = Math.min(4.2, h * 0.25);
    const bodyH = Math.max(4.0, h - shopH);

    // 1階店舗層
    const shopMesh = new THREE.Mesh(new THREE.BoxGeometry(w, shopH, d), shopMat);
    shopMesh.position.y = shopH * 0.5;
    shopMesh.castShadow = true;
    shopMesh.receiveShadow = true;
    group.add(shopMesh);

    // 庇（ひさし）
    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.45, 0.28, d + 0.45),
      roofMat
    );
    awning.position.y = shopH;
    group.add(awning);

    // 中層〜高層部
    const bodyMesh = new THREE.Mesh(new THREE.BoxGeometry(w - 0.15, bodyH, d - 0.15), facadeMat);
    bodyMesh.position.y = shopH + bodyH * 0.5;
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    group.add(bodyMesh);

    // 屋上パラペット縁＆塔屋・空調機
    const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 0.7, d + 0.1), roofMat);
    cap.position.y = h + 0.35;
    group.add(cap);

    const pentW = w * 0.36;
    const pentD = d * 0.36;
    const pent = new THREE.Mesh(new THREE.BoxGeometry(pentW, 2.8, pentD), roofMat);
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

    // 地面を道頓堀川（Z = 38〜56）の南北に分割して川面を自然に掘り下げる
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

    // 御堂筋 幹線車道（幅20m・南北340m）
    const roadMat = new THREE.MeshStandardMaterial({
      map: createRoadTexture(26), roughness: 0.78, metalness: 0.05
    });
    const midosujiMain = new THREE.Mesh(new THREE.PlaneGeometry(20, 340), roadMat);
    midosujiMain.rotation.x = -Math.PI / 2;
    midosujiMain.position.set(0, 0.025, 0);
    midosujiMain.receiveShadow = true;
    this.scene.add(midosujiMain);

    // 側道（東西両脇・幅3.6m）
    const sideRoadMat = new THREE.MeshStandardMaterial({ color: 0x353b42, roughness: 0.84 });
    [-13.8, 13.8].forEach((x) => {
      const sr = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 340), sideRoadMat);
      sr.rotation.x = -Math.PI / 2;
      sr.position.set(x, 0.022, 0);
      sr.receiveShadow = true;
      this.scene.add(sr);
    });

    // 交差する大通り（長堀通 Z=-58、難波千日前通 Z=+124）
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

    // 段差付き歩道（インターロッキング＋点字ブロック）
    const sidewalkMat = new THREE.MeshStandardMaterial({
      map: createSidewalkTexture(2, 46), roughness: 0.85
    });
    const sidewalkSegments = [
      // 北側（長堀通より北）
      { x: -18.2, z: -118, w: 5.0, d: 100 },
      { x: 18.2, z: -118, w: 5.0, d: 100 },
      // 中間（長堀通〜道頓堀川：西側は工事区画入口を開ける）
      { x: -18.2, z: -24, w: 5.0, d: 48 },
      { x: 18.2, z: -5, w: 5.0, d: 86 },
      // 南側（道頓堀川〜難波通：東側は資材ヤード入口を開ける）
      { x: -18.2, z: 86, w: 5.0, d: 58 },
      { x: 18.2, z: 62, w: 5.0, d: 10 }
    ];
    sidewalkSegments.forEach((s) => {
      const sw = new THREE.Mesh(new THREE.BoxGeometry(s.w, 0.22, s.d), sidewalkMat);
      sw.position.set(s.x, 0.11, s.z);
      sw.receiveShadow = true;
      this.scene.add(sw);
    });

    // 植樹帯の中央縁石（イチョウ並木が並ぶ帯）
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

    // 横断歩道（長堀通・道頓堀橋手前・難波通）
    const cwMat = new THREE.MeshBasicMaterial({
      map: createCrosswalkTexture(), transparent: true, opacity: 0.92
    });
    [-47, -69, 32, 112].forEach((z) => {
      const cw = new THREE.Mesh(new THREE.PlaneGeometry(20, 4.2), cwMat);
      cw.rotation.x = -Math.PI / 2;
      cw.position.set(0, 0.036, z);
      this.scene.add(cw);
    });
  }

  _buildDotonboriRiverAndBridge() {
    // 道頓堀川（Z = 38〜56、水面 Y = -1.1）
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

    // 南北コンクリート護岸壁＆とんぼりリバーウォーク遊歩道
    const bankNorth = new THREE.Mesh(new THREE.BoxGeometry(340, 2.2, 2.0), this.concreteMat);
    bankNorth.position.set(0, -0.75, 37.5);
    bankNorth.receiveShadow = true;
    this.scene.add(bankNorth);

    const bankSouth = new THREE.Mesh(new THREE.BoxGeometry(340, 2.2, 2.0), this.concreteMat);
    bankSouth.position.set(0, -0.75, 56.5);
    bankSouth.receiveShadow = true;
    this.scene.add(bankSouth);

    // 川への転落防止（橋の幅 X=-19〜+19 を除いて東西の川を走行禁止に）
    this._addCollider3D(-170, -19.5, -2, 1.5, 37.5, 56.5, true);
    this._addCollider3D(19.5, 170, -2, 1.5, 37.5, 56.5, true);

    // 道頓堀橋（御堂筋が川を跨ぐコンクリート橋＆欄干）
    const bridgeSlab = new THREE.Mesh(new THREE.BoxGeometry(40, 0.7, 20), this.concreteMat);
    bridgeSlab.position.set(0, -0.34, 47);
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
    // 1. 多層葉の御堂筋イチョウ並木（InstancedMeshで超軽量・自然な樹形）
    const treePos = [];
    for (let z = -140; z <= 110; z += 13) {
      if ((z > -72 && z < -44) || (z > 30 && z < 64)) continue;
      treePos.push({ x: -11.0, z });
      treePos.push({ x: 11.0, z });
    }

    const trunkGeo = new THREE.CylinderGeometry(0.20, 0.30, 3.8, 7);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x524234, roughness: 0.92 });
    const leafGeo = new THREE.DodecahedronGeometry(1.55, 1);
    const leafMatA = new THREE.MeshStandardMaterial({ color: 0xe2b126, roughness: 0.78 });
    const leafMatB = new THREE.MeshStandardMaterial({ color: 0xc9961c, roughness: 0.82 });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treePos.length);
    const leavesA = new THREE.InstancedMesh(leafGeo, leafMatA, treePos.length * 3);
    const leavesB = new THREE.InstancedMesh(leafGeo, leafMatB, treePos.length * 2);
    trunks.castShadow = true;
    leavesA.castShadow = true;

    const dummy = new THREE.Object3D();
    treePos.forEach((p, i) => {
      dummy.position.set(p.x, 1.9, p.z);
      dummy.scale.set(1, 1, 1);
      dummy.rotation.set(0, i * 0.7, 0);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      // 3層の明るい黄金葉
      const offsetsA = [[0, 5.2, 0, 1.25], [-0.9, 4.3, 0.6, 0.95], [0.85, 4.5, -0.5, 0.92]];
      offsetsA.forEach(([ox, oy, oz, sc], k) => {
        dummy.position.set(p.x + ox, oy, p.z + oz);
        dummy.scale.set(sc, sc * 1.12, sc);
        dummy.rotation.set(k * 0.4, i * 1.1, 0);
        dummy.updateMatrix();
        leavesA.setMatrixAt(i * 3 + k, dummy.matrix);
      });

      // 2層の陰影葉
      const offsetsB = [[0.7, 4.1, 0.7, 0.88], [-0.7, 5.6, -0.5, 0.82]];
      offsetsB.forEach(([ox, oy, oz, sc], k) => {
        dummy.position.set(p.x + ox, oy, p.z + oz);
        dummy.scale.set(sc, sc * 1.05, sc);
        dummy.rotation.set(0.3, i * 0.9 + k, 0);
        dummy.updateMatrix();
        leavesB.setMatrixAt(i * 2 + k, dummy.matrix);
      });
    });
    this.scene.add(trunks, leavesA, leavesB);

    // 2. 街灯＆ガードレール（InstancedMesh）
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

    // 3. 日本の青看板（方面案内標識）と信号機
    this._addOverheadBlueSign(-11.2, -32, '難波・道頓堀', '↑  千日前', Math.PI);
    this._addOverheadBlueSign(11.2, 24, '心斎橋・本町', '↑  梅田', 0);
    this._addTrafficLight(10.8, -46, Math.PI);
    this._addTrafficLight(-10.8, 30, Math.PI);

    // 4. 御堂筋沿いの停車車両（生活感・スケール基準）
    this._addParkedVehicle(-13.8, -18, Math.PI, 0x2b5c8f, false);
    this._addParkedVehicle(13.8, -28, 0, 0xd8dee4, true);
    this._addParkedVehicle(13.8, 12, 0, 0x3b424c, false);
    this._addParkedVehicle(-13.8, 74, Math.PI, 0xd97706, true);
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

  _addParkedVehicle(x, z, rotY, colorHex, isTruck) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;

    const bodyMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.38, metalness: 0.3 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x263544, roughness: 0.15, metalness: 0.6 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x181a1d, roughness: 0.9 });

    if (isTruck) {
      const cab = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.8, 1.8), bodyMat);
      cab.position.set(0, 1.35, -1.7);
      cab.castShadow = true;
      const bed = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.2, 3.6), new THREE.MeshStandardMaterial({ color: 0x737d87, roughness: 0.7 }));
      bed.position.set(0, 1.15, 1.0);
      bed.castShadow = true;
      g.add(cab, bed);
    } else {
      const lower = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.8, 4.2), bodyMat);
      lower.position.y = 0.72;
      lower.castShadow = true;
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.68, 2.2), glassMat);
      cabin.position.set(0, 1.42, 0.15);
      g.add(lower, cabin);
    }

    [[-0.88, -1.3], [0.88, -1.3], [-0.88, 1.3], [0.88, 1.3]].forEach(([tx, tz]) => {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.25, 10), tireMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(tx, 0.36, tz);
      g.add(wheel);
    });

    this.scene.add(g);
    this._addCollider3D(x - 1.2, x + 1.2, 0, 2.5, z - 2.6, z + 2.6, true);
  }

  _buildCityBuildings() {
    // 昼間の明るい大阪オフィス・商業ビル外壁バリエーション（5種）
    const facades = [
      new THREE.MeshStandardMaterial({ map: createBuildingFacadeTexture('#d5dce3', '#7ca8cc', 6, 12, 'office'), roughness: 0.55, metalness: 0.18 }),
      new THREE.MeshStandardMaterial({ map: createBuildingFacadeTexture('#d9cfc1', '#6e96b8', 5, 10, 'office'), roughness: 0.65, metalness: 0.12 }),
      new THREE.MeshStandardMaterial({ map: createBuildingFacadeTexture('#4d647a', '#8ab8db', 8, 14, 'glass'), roughness: 0.28, metalness: 0.55 }),
      new THREE.MeshStandardMaterial({ map: createBuildingFacadeTexture('#bcc5ce', '#6389ab', 6, 11, 'office'), roughness: 0.60, metalness: 0.2 }),
      new THREE.MeshStandardMaterial({ map: createBuildingFacadeTexture('#c8bdb3', '#5c82a3', 5, 9, 'office'), roughness: 0.70, metalness: 0.12 })
    ];
    const shops = [
      new THREE.MeshStandardMaterial({ map: createShopfrontTexture('#1d4ed8'), roughness: 0.35 }),
      new THREE.MeshStandardMaterial({ map: createShopfrontTexture('#991b1b'), roughness: 0.35 }),
      new THREE.MeshStandardMaterial({ map: createShopfrontTexture('#0f766e'), roughness: 0.35 }),
      new THREE.MeshStandardMaterial({ map: createShopfrontTexture('#374151'), roughness: 0.35 })
    ];
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x8c949e, roughness: 0.8 });

    // 御堂筋 西側（道頓堀工事区画 Z=0〜36 を切り抜いて配置）
    const westBlocks = [
      { x: -32, z: -124, w: 20, h: 36, d: 22, f: 2, s: 0 },
      { x: -32, z: -98,  w: 20, h: 30, d: 22, f: 0, s: 3 },
      { x: -32, z: -76,  w: 20, h: 42, d: 18, f: 1, s: 1 },
      { x: -32, z: -34,  w: 20, h: 32, d: 22, f: 3, s: 2 },
      { x: -32, z: -12,  w: 20, h: 26, d: 18, f: 0, s: 0 },
      // 工事区画の奥（西側壁面：ここがブーム貫通ストッパーの壁になる）
      { x: -56, z: 16,   w: 18, h: 34, d: 34, f: 2, s: 3 },
      // 道頓堀川より南（難波西側）
      { x: -32, z: 72,   w: 20, h: 28, d: 22, f: 4, s: 1 },
      { x: -32, z: 98,   w: 20, h: 36, d: 24, f: 1, s: 0 },
      { x: -32, z: 146,  w: 22, h: 38, d: 22, f: 2, s: 3 }
    ];

    // 御堂筋 東側（難波資材ヤード Z=68〜112 を切り抜いて配置）
    const eastBlocks = [
      { x: 32, z: -124, w: 20, h: 40, d: 22, f: 0, s: 2 },
      { x: 32, z: -98,  w: 20, h: 34, d: 22, f: 2, s: 0 },
      { x: 32, z: -76,  w: 20, h: 28, d: 18, f: 4, s: 1 },
      { x: 32, z: -34,  w: 20, h: 38, d: 22, f: 1, s: 3 },
      { x: 32, z: -8,   w: 20, h: 30, d: 22, f: 2, s: 0 },
      { x: 32, z: 20,   w: 20, h: 24, d: 24, f: 4, s: 1 },
      // 難波資材ヤードの奥（東側壁面）
      { x: 58, z: 90,   w: 18, h: 32, d: 42, f: 3, s: 2 },
      { x: 32, z: 146,  w: 22, h: 42, d: 22, f: 0, s: 1 }
    ];

    [...westBlocks, ...eastBlocks].forEach((b) => {
      this._addLayeredBuilding(b.x, b.z, b.w, b.h, b.d, facades[b.f], shops[b.s], roofMat, true);
    });

    // 道頓堀川沿いの商業雑居ビル＋縦横カラフル看板群（大阪らしさの核心）
    const riverBuildings = [
      { x: 52,  z: 28, w: 14, h: 22, d: 14, f: 4, s: 1 },
      { x: 68,  z: 28, w: 14, h: 26, d: 14, f: 1, s: 0 },
      { x: 52,  z: 66, w: 14, h: 24, d: 14, f: 0, s: 1 },
      { x: 68,  z: 66, w: 14, h: 28, d: 14, f: 2, s: 2 },
      { x: -52, z: 66, w: 16, h: 26, d: 14, f: 3, s: 1 }
    ];
    riverBuildings.forEach((b) => {
      this._addLayeredBuilding(b.x, b.z, b.w, b.h, b.d, facades[b.f], shops[b.s], roofMat, true);
    });

    // 道頓堀・難波の商業看板群（完全オリジナル意匠・縦型＆横型）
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
    // ブース1：道頓堀 工事区画（西側ポケット X=-45〜-16, Z=0〜36）
    const fenceMat = new THREE.MeshStandardMaterial({
      map: createFenceTexture(8), roughness: 0.65
    });
    const fenceShortMat = new THREE.MeshStandardMaterial({
      map: createFenceTexture(4), roughness: 0.65
    });

    // 白い仮囲い鋼板フェンス（北側・西側・御堂筋沿いの南半分。北側ゲートから進入可能）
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

    // カラーコーン（現場ゲート両脇）
    this._addTrafficCones([
      [-16.4, 3.0], [-16.4, 17.5], [-20.0, 1.6], [-38.0, 35.0]
    ]);

    // ベスト停車枠 (-26, 17)
    this._createParkingZone('dotonbori', -26, 17, Math.PI * 0.9);

    // 川沿いの橋梁架台（高さ4.2m・中心 -28, 31）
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

    // ターゲット枠2箇所（停車枠(-26,17)から距離14.1m / 11.4m）
    this._createTargetZone('dotonbori', 'doton_steel', -28, bh, 31, 7.2, 3.6, 0xf0b429);
    this._createTargetZone('dotonbori', 'doton_sign', -37, 0, 21, 4.4, 6.2, 0x38bdf8);

    // 荷物2点（停車枠(-26,17)から距離11.2m / 11.7m）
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
    // ブース2：難波 資材ヤード（東側ポケット X=16〜47, Z=68〜112）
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

    // ベスト停車枠 (27, 89)
    this._createParkingZone('namba', 27, 89, -Math.PI / 2);

    // 大型トレーラー荷台（高さ1.6m・停車枠から北側12m）
    const tx = 29;
    const tz = 76;
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x262c34, roughness: 0.6, metalness: 0.5 });
    const cabMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, metalness: 0.25 });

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

    // 荷下ろし指定枠2箇所（停車枠(27,89)から距離12.2m / 13.6m）
    this._createTargetZone('namba', 'namba_red', 24, 0, 101, 6.4, 3.6, 0xf0b429);
    this._createTargetZone('namba', 'namba_blue', 36, 0, 100, 6.4, 3.6, 0x38bdf8);

    // トレーラー上のコンテナ2基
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

    // 自由積み上げ用コンクリートブロック（サンドボックス遊び用）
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
    // 360°を囲む遠景大阪ビル群シルエット（地平線が途切れないようにする）
    const skyMat = new THREE.MeshStandardMaterial({ color: 0x8ea3b8, roughness: 0.85 });
    const count = 48;
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    const skyline = new THREE.InstancedMesh(boxGeo, skyMat, count);
    const dummy = new THREE.Object3D();

    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const radius = 195 + (i % 3) * 18;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      // 御堂筋の真南（通天閣が見える抜け）だけ少し低く開ける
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

    // 通天閣風タワー（正しい方位：難波のさらに南 Z = +205）
    const tower = new THREE.Group();
    tower.position.set(6, 0, 205);
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.45, metalness: 0.55 });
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
    // 道頓堀川周辺で横風が吹く
    if (z > 4 && z < 66) {
      const speed = 5.4 + Math.sin(time * 0.65) * 2.4 + Math.cos(time * 1.3) * 0.8;
      return { wx: speed * 0.88, wz: speed * 0.46, speed };
    }
    return { wx: 0, wz: 0, speed: 0 };
  }

  // 走行時の2D衝突押し戻し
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

  // ブーム線分と建物の3D貫通チェック（ビル本体のみ対象・低いフェンスは越えられる）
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

  // 吊り荷・フックの建物壁面押し戻し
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
