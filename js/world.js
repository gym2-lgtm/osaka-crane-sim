import * as THREE from 'three';
import {
  createAsphaltTextures,
  createRoadTextures,
  createConcreteTextures,
  createBuildingFacadeTextures,
  createWaterTexture,
  createSignboardTexture,
  createParkingMarkingTexture,
  createContainerTextures,
  createHazardTexture,
  createMetalTexture
} from './textures.js?v=3';

export class OsakaCityWorld {
  constructor(scene) {
    this.scene = scene;
    this.cargos = [];
    this.zones = [];
    this.parkingZones = [];
    this.platforms = [];
    this.colliders = [];
    this.waterMeshes = [];
    this.envTime = 0;

    this.parkingTex = createParkingMarkingTexture();

    this.missions = {
      umeda: {
        title: '梅田 高層現場',
        total: 2,
        done: 0,
        cleared: false,
        precisionLimit: 2.2
      },
      dotonbori: {
        title: '道頓堀 川沿い',
        total: 2,
        done: 0,
        cleared: false
      },
      nanko: {
        title: '南港 埠頭',
        total: 2,
        done: 0,
        cleared: false,
        timerActive: false,
        timeLeft: 120.0,
        failed: false
      },
      yumeshima: {
        title: '夢洲 自由広場',
        total: 0,
        done: 0,
        cleared: false,
        sandbox: true
      }
    };

    // 各現場のスポーン位置（停車枠のすぐ手前・正面を向いた状態）
    this.spawnPoints = {
      midosuji: { x: 0, z: 24, heading: 0, name: '御堂筋' },
      umeda: { x: -64, z: -60, heading: 0.78, name: '梅田現場' },
      dotonbori: { x: 58, z: -22, heading: -Math.PI / 2, name: '道頓堀' },
      nanko: { x: -66, z: 72, heading: Math.PI, name: '南港埠頭' },
      yumeshima: { x: 58, z: 74, heading: -2.35, name: '夢洲広場' }
    };

    this._setupAtmosphere();
    this._buildBaseAndRoads();
    this._buildMidosujiAndTrees();
    this._buildUmedaBooth();
    this._buildDotonboriBooth();
    this._buildNankoBooth();
    this._buildYumeshimaSandbox();
    this._buildOsakaLandmarks();
  }

  _setupAtmosphere() {
    this.scene.background = new THREE.Color(0x98b5cd);
    this.scene.fog = new THREE.FogExp2(0x98b5cd, 0.0036);

    const hemi = new THREE.HemisphereLight(0xe0f0ff, 0x3a3f46, 0.9);
    this.scene.add(hemi);

    this.sun = new THREE.DirectionalLight(0xfff5e4, 2.25);
    this.sun.position.set(55, 88, 42);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.width = 2048;
    this.sun.shadow.mapSize.height = 2048;
    this.sun.shadow.camera.near = 10;
    this.sun.shadow.camera.far = 260;
    const d = 68;
    this.sun.shadow.camera.left = -d;
    this.sun.shadow.camera.right = d;
    this.sun.shadow.camera.top = d;
    this.sun.shadow.camera.bottom = -d;
    this.sun.shadow.bias = -0.0005;

    this.sunTarget = new THREE.Object3D();
    this.scene.add(this.sunTarget);
    this.sun.target = this.sunTarget;
    this.scene.add(this.sun);
  }

  updateSunTarget(cx, cz) {
    this.sunTarget.position.set(cx, 0, cz);
    this.sun.position.set(cx + 55, 88, cz + 42);
  }

  updateEnvironment(dt, craneX, craneZ, attachedCargo) {
    this.envTime += dt;
    for (const w of this.waterMeshes) {
      w.material.map.offset.y += dt * 0.04;
    }

    // 停車枠の反応（中に入ると緑に光る）
    for (const pz of this.parkingZones) {
      const dist = Math.hypot(craneX - pz.x, craneZ - pz.z);
      pz.occupied = dist < pz.radius;
      pz.mat.color.setHex(pz.occupied ? 0x4ade80 : 0xffffff);
    }

    // 未クリア課題荷物の吊りリング点滅（どの荷物を運ぶか一目で分かる）
    const pulse = 0.5 + 0.5 * Math.sin(this.envTime * 5.2);
    for (const c of this.cargos) {
      if (c.isMissionCargo && !c.completed && !c.attached) {
        c.updatePulse(pulse);
      } else {
        c.updatePulse(0);
      }
    }

    // 吊っている荷物に対応する設置枠を明るく強調
    for (const z of this.zones) {
      if (z.completed) {
        z.mat.color.setHex(0x22c55e);
        z.mat.opacity = 0.95;
      } else if (attachedCargo && attachedCargo.tag === z.cargoTag) {
        z.mat.color.setHex(z.baseColor);
        z.mat.opacity = 0.55 + 0.45 * pulse;
      } else {
        z.mat.color.setHex(z.baseColor);
        z.mat.opacity = 0.85;
      }
    }
  }

  isInParkingZone(areaId) {
    const pz = this.parkingZones.find((p) => p.areaId === areaId);
    return pz ? pz.occupied : false;
  }

  _addCollider(minX, maxX, minZ, maxZ) {
    this.colliders.push({ minX, maxX, minZ, maxZ });
  }

  _addBuilding(x, z, w, h, d, mat, castShadow = true) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, h * 0.5, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    this._addCollider(x - w * 0.5, x + w * 0.5, z - d * 0.5, z + d * 0.5);
    return mesh;
  }

  _createParkingZone(areaId, x, z, rotationY = 0) {
    const mat = new THREE.MeshBasicMaterial({
      map: this.parkingTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.92
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 8.8), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = rotationY;
    mesh.position.set(x, 0.045, z);
    this.scene.add(mesh);

    this.parkingZones.push({
      areaId,
      x,
      z,
      radius: 4.4,
      mat,
      occupied: false
    });
  }

  _createTargetZone(areaId, cargoTag, x, y, z, w, d, colorHex) {
    const group = new THREE.Group();
    group.position.set(x, y + 0.05, z);

    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.88
    });
    const t = 0.34;
    const top = new THREE.Mesh(new THREE.PlaneGeometry(w, t), mat);
    top.position.z = -d / 2;
    const bottom = new THREE.Mesh(new THREE.PlaneGeometry(w, t), mat);
    bottom.position.z = d / 2;
    const left = new THREE.Mesh(new THREE.PlaneGeometry(t, d), mat);
    left.position.x = -w / 2;
    const right = new THREE.Mesh(new THREE.PlaneGeometry(t, d), mat);
    right.position.x = w / 2;

    // 薄い床面塗り（色ペアリングを一目で視認）
    const fillMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.16
    });
    const fill = new THREE.Mesh(new THREE.PlaneGeometry(w - t, d - t), fillMat);
    fill.rotation.x = -Math.PI / 2;
    group.add(fill);

    [top, bottom, left, right].forEach((m) => {
      m.rotation.x = -Math.PI / 2;
      group.add(m);
    });

    this.scene.add(group);
    this.zones.push({
      areaId,
      cargoTag,
      x,
      y,
      z,
      w,
      d,
      mat,
      fillMat,
      baseColor: colorHex,
      completed: false
    });
  }

  _buildBaseAndRoads() {
    const asphalt = createAsphaltTextures(58);
    const groundMat = new THREE.MeshStandardMaterial({
      map: asphalt.map,
      bumpMap: asphalt.bumpMap,
      bumpScale: 0.05,
      roughness: 0.88,
      metalness: 0.05
    });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(340, 340), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    const roadNS = new THREE.MeshStandardMaterial({
      map: createRoadTextures(22), roughness: 0.82
    });
    const midosuji = new THREE.Mesh(new THREE.PlaneGeometry(22, 280), roadNS);
    midosuji.rotation.x = -Math.PI / 2;
    midosuji.position.set(0, 0.02, 0);
    midosuji.receiveShadow = true;
    this.scene.add(midosuji);

    const roadEW = new THREE.MeshStandardMaterial({
      map: createRoadTextures(18), roughness: 0.82
    });
    const eastWest = new THREE.Mesh(new THREE.PlaneGeometry(18, 240), roadEW);
    eastWest.rotation.x = -Math.PI / 2;
    eastWest.rotation.z = Math.PI / 2;
    eastWest.position.set(0, 0.025, 0);
    eastWest.receiveShadow = true;
    this.scene.add(eastWest);

    const subRoadMat = new THREE.MeshStandardMaterial({ color: 0x2c3036, roughness: 0.9 });
    const accessRoads = [
      { x: -64, z: -32, w: 12, d: 64 },
      { x: -66, z: 36, w: 12, d: 72 },
      { x: 60, z: 34, w: 12, d: 68 }
    ];
    accessRoads.forEach((r) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(r.w, r.d), subRoadMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(r.x, 0.02, r.z);
      m.receiveShadow = true;
      this.scene.add(m);
    });
  }

  _buildMidosujiAndTrees() {
    const treePositions = [];
    for (let z = -112; z <= 112; z += 14) {
      if (Math.abs(z) < 16) continue;
      treePositions.push({ x: -13.5, z });
      treePositions.push({ x: 13.5, z });
    }

    const trunkGeo = new THREE.CylinderGeometry(0.24, 0.34, 3.6, 8);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b3b2c, roughness: 0.9 });
    const foliageGeo = new THREE.DodecahedronGeometry(2.1, 0);
    const foliageMat = new THREE.MeshStandardMaterial({ color: 0xd9a826, roughness: 0.85 });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length);
    const foliages = new THREE.InstancedMesh(foliageGeo, foliageMat, treePositions.length);
    trunks.castShadow = true;
    foliages.castShadow = true;

    const dummy = new THREE.Object3D();
    treePositions.forEach((p, idx) => {
      dummy.position.set(p.x, 1.8, p.z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      trunks.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(p.x, 4.7, p.z);
      dummy.scale.set(1.0, 1.25, 1.0);
      dummy.updateMatrix();
      foliages.setMatrixAt(idx, dummy.matrix);
    });
    this.scene.add(trunks, foliages);

    const bMatA = new THREE.MeshStandardMaterial({
      map: createBuildingFacadeTextures('#34404e', '#6d94b5', 6, 12), roughness: 0.55, metalness: 0.25
    });
    const bMatB = new THREE.MeshStandardMaterial({
      map: createBuildingFacadeTextures('#4b5563', '#8ca7bd', 5, 10), roughness: 0.65, metalness: 0.2
    });
    const bMatC = new THREE.MeshStandardMaterial({
      map: createBuildingFacadeTextures('#2b3340', '#547a9c', 8, 14), roughness: 0.45, metalness: 0.35
    });

    const buildings = [
      { x: -28, z: -36, w: 18, h: 32, d: 20, m: bMatA },
      { x: -28, z: -64, w: 18, h: 42, d: 20, m: bMatC },
      { x: -28, z: -96, w: 18, h: 38, d: 22, m: bMatB },
      { x: -28, z: 36, w: 18, h: 28, d: 20, m: bMatB },
      { x: -28, z: 68, w: 18, h: 24, d: 20, m: bMatA },
      { x: 28, z: -38, w: 18, h: 34, d: 22, m: bMatC },
      { x: 28, z: -70, w: 18, h: 44, d: 20, m: bMatA },
      { x: 28, z: -100, w: 18, h: 30, d: 20, m: bMatB },
      { x: 28, z: 36, w: 18, h: 26, d: 20, m: bMatA },
      { x: 28, z: 68, w: 18, h: 22, d: 20, m: bMatB }
    ];
    buildings.forEach((b) => this._addBuilding(b.x, b.z, b.w, b.h, b.d, b.m));
  }

  _buildUmedaBooth() {
    // 梅田ベスト停車枠: (-69, -65)
    // すべての荷物と屋上設置枠が停車枠から10.5m〜15.5mに収まる設計
    this._createParkingZone('umeda', -69, -65, 0.78);

    const conc = createConcreteTextures(3, 3);
    const deckMat = new THREE.MeshStandardMaterial({
      map: conc.map, bumpMap: conc.bumpMap, bumpScale: 0.04, roughness: 0.85
    });
    const steelMat = new THREE.MeshStandardMaterial({
      map: createMetalTexture('#3a434d'), roughness: 0.45, metalness: 0.72
    });
    const hazardMat = new THREE.MeshStandardMaterial({
      map: createHazardTexture(6, 1), roughness: 0.55
    });

    // 建設中ビル躯体（高さ7.5m）中心(-81, -77)
    const px = -81;
    const pz = -77;
    const pw = 13;
    const pd = 13;
    const ph = 7.5;

    const core = new THREE.Mesh(new THREE.BoxGeometry(pw - 1.2, ph - 0.5, pd - 1.2), deckMat);
    core.position.set(px, (ph - 0.5) * 0.5, pz);
    core.castShadow = true;
    core.receiveShadow = true;
    this.scene.add(core);
    this._addCollider(px - pw * 0.5, px + pw * 0.5, pz - pd * 0.5, pz + pd * 0.5);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.5, pd), deckMat);
    roof.position.set(px, ph - 0.25, pz);
    roof.castShadow = true;
    roof.receiveShadow = true;
    this.scene.add(roof);

    const rim = new THREE.Mesh(new THREE.BoxGeometry(pw + 0.2, 0.35, pd + 0.2), hazardMat);
    rim.position.set(px, ph - 0.25, pz);
    this.scene.add(rim);

    [[-6.0, -6.0], [6.0, -6.0], [-6.0, 6.0], [6.0, 6.0]].forEach(([dx, dz]) => {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.5, ph + 1.0, 0.5), steelMat);
      col.position.set(px + dx, (ph + 1.0) * 0.5, pz + dz);
      col.castShadow = true;
      this.scene.add(col);
    });

    this.platforms.push({ x: px, z: pz, halfW: pw * 0.5, halfD: pd * 0.5, topY: ph });

    const tallMat = new THREE.MeshStandardMaterial({
      map: createBuildingFacadeTextures('#232d3a', '#6389ab', 8, 18), roughness: 0.4, metalness: 0.4
    });
    this._addBuilding(-112, -88, 22, 62, 22, tallMat);
    this._addBuilding(-84, -116, 26, 54, 18, tallMat);
    this._addBuilding(-112, -52, 20, 46, 20, tallMat);

    // 屋上ターゲット枠2箇所（停車枠(-69,-65)から距離13.6m / 14.3m）
    this._createTargetZone('umeda', 'umeda_steel', -79.5, ph, -73.5, 6.2, 3.0, 0xf0b429);
    this._createTargetZone('umeda', 'umeda_hvac', -77.5, ph, -79.0, 4.6, 4.2, 0x38bdf8);

    // 地上荷物2点（停車枠(-69,-65)から距離11.4m / 11.4m・色ペアリング済）
    this._addCargo({
      name: '鉄骨ユニット',
      areaId: 'umeda',
      tag: 'umeda_steel',
      pairColor: 0xf0b429,
      isMissionCargo: true,
      mass: 4.5,
      size: new THREE.Vector3(5.2, 1.0, 1.4),
      pos: new THREE.Vector3(-80, 0.5, -62),
      material: new THREE.MeshStandardMaterial({
        map: createMetalTexture('#5d6b78'), roughness: 0.35, metalness: 0.8
      })
    });

    this._addCargo({
      name: '大型空調機',
      areaId: 'umeda',
      tag: 'umeda_hvac',
      pairColor: 0x38bdf8,
      isMissionCargo: true,
      mass: 3.8,
      size: new THREE.Vector3(3.2, 2.0, 2.6),
      pos: new THREE.Vector3(-64, 1.0, -76),
      material: new THREE.MeshStandardMaterial({
        map: createMetalTexture('#c2cbd4'), roughness: 0.45, metalness: 0.45
      })
    });
  }

  _buildDotonboriBooth() {
    // 道頓堀ベスト停車枠: (65, -22)
    this._createParkingZone('dotonbori', 65, -22, -Math.PI / 2);

    const waterTex = createWaterTexture(4, 24);
    const waterMat = new THREE.MeshStandardMaterial({
      map: waterTex, roughness: 0.22, metalness: 0.35
    });
    const river = new THREE.Mesh(new THREE.PlaneGeometry(34, 260), waterMat);
    river.rotation.x = -Math.PI / 2;
    river.position.set(100, -0.35, -10);
    this.scene.add(river);
    this.waterMeshes.push(river);

    this._addCollider(81.5, 118, -140, 120);

    const conc = createConcreteTextures(12, 1);
    const wallMat = new THREE.MeshStandardMaterial({ map: conc.map, roughness: 0.85 });
    const westBank = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.4, 250), wallMat);
    westBank.position.set(82.5, 0.3, -10);
    westBank.receiveShadow = true;
    this.scene.add(westBank);

    const eastBank = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.4, 250), wallMat);
    eastBank.position.set(117.5, 0.3, -10);
    this.scene.add(eastBank);

    const facadeMat = new THREE.MeshStandardMaterial({
      map: createBuildingFacadeTextures('#3d3538', '#9eb8cc', 5, 10), roughness: 0.6
    });
    const signConfigs = [
      { z: -50, h: 24, bg: '#b91c1c', ac: '#f59e0b', txt: '道頓堀' },
      { z: -26, h: 28, bg: '#1d4ed8', ac: '#38bdf8', txt: '大 阪' },
      { z: -2, h: 22, bg: '#047857', ac: '#fbbf24', txt: '中之島' },
      { z: 22, h: 26, bg: '#7c2d12', ac: '#f97316', txt: '安全第一' }
    ];
    signConfigs.forEach((sc) => {
      this._addBuilding(130, sc.z, 18, sc.h, 20, facadeMat, false);
      const signMat = new THREE.MeshStandardMaterial({
        map: createSignboardTexture(sc.bg, sc.ac, sc.txt),
        roughness: 0.3,
        emissive: new THREE.Color(sc.bg),
        emissiveIntensity: 0.22
      });
      const sign = new THREE.Mesh(new THREE.BoxGeometry(0.6, 5.2, 10.5), signMat);
      sign.position.set(120.5, 10.5, sc.z);
      this.scene.add(sign);
    });

    // 川沿いの橋梁架台（高さ4.5m）中心(79, -28)
    const bx = 79;
    const bz = -28;
    const bh = 4.5;
    const deckMat = new THREE.MeshStandardMaterial({
      map: createConcreteTextures(2, 2).map, roughness: 0.85
    });
    const bridgeDeck = new THREE.Mesh(new THREE.BoxGeometry(8, 0.6, 11), deckMat);
    bridgeDeck.position.set(bx, bh - 0.3, bz);
    bridgeDeck.castShadow = true;
    bridgeDeck.receiveShadow = true;
    this.scene.add(bridgeDeck);

    const pierMat = new THREE.MeshStandardMaterial({ color: 0x525a64, roughness: 0.85 });
    [[-3.0, -4.2], [3.0, -4.2], [-3.0, 4.2], [3.0, 4.2]].forEach(([dx, dz]) => {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(0.85, bh, 0.85), pierMat);
      pier.position.set(bx + dx, bh * 0.5, bz + dz);
      pier.castShadow = true;
      this.scene.add(pier);
    });
    this.platforms.push({ x: bx, z: bz, halfW: 4.0, halfD: 5.5, topY: bh });

    // ターゲット枠2箇所（停車枠(65,-22)から距離15.2m / 13.4m）
    this._createTargetZone('dotonbori', 'doton_girder', 79, bh, -28, 4.2, 7.6, 0xf0b429);
    this._createTargetZone('dotonbori', 'doton_sign', 77, 0, -16, 4.4, 6.4, 0x38bdf8);

    // 道頓堀荷物2点（停車枠(65,-22)から距離11.2m / 11.2m）
    this._addCargo({
      name: '橋梁鋼材',
      areaId: 'dotonbori',
      tag: 'doton_girder',
      pairColor: 0xf0b429,
      isMissionCargo: true,
      mass: 5.2,
      size: new THREE.Vector3(1.6, 1.2, 6.0),
      pos: new THREE.Vector3(67, 0.6, -33),
      material: new THREE.MeshStandardMaterial({
        map: createMetalTexture('#355c7d'), roughness: 0.4, metalness: 0.75
      })
    });

    this._addCargo({
      name: '大型看板枠',
      areaId: 'dotonbori',
      tag: 'doton_sign',
      pairColor: 0x38bdf8,
      isMissionCargo: true,
      mass: 3.2,
      size: new THREE.Vector3(1.4, 2.8, 5.0),
      pos: new THREE.Vector3(67, 1.4, -11),
      material: new THREE.MeshStandardMaterial({
        map: createSignboardTexture('#b91c1c', '#f59e0b', '大阪施工'),
        roughness: 0.4
      })
    });
  }

  _buildNankoBooth() {
    // 南港ベスト停車枠: (-66, 80)（トレーラーと設置枠の中央配置で両方確実に届く）
    this._createParkingZone('nanko', -66, 80, Math.PI);

    const seaTex = createWaterTexture(12, 6);
    const seaMat = new THREE.MeshStandardMaterial({
      map: seaTex, roughness: 0.25, metalness: 0.35
    });
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(180, 70), seaMat);
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(-70, -0.4, 146);
    this.scene.add(sea);
    this.waterMeshes.push(sea);

    this._addCollider(-160, 20, 111.5, 160);
    const quayMat = new THREE.MeshStandardMaterial({
      map: createHazardTexture(18, 1), roughness: 0.6
    });
    const quayEdge = new THREE.Mesh(new THREE.BoxGeometry(140, 0.4, 1.0), quayMat);
    quayEdge.position.set(-80, 0.2, 111.5);
    this.scene.add(quayEdge);

    // トレーラー（南側・停車枠(-66, 80)から距離約11.5m）
    const tx = -78;
    const tz = 80;
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x262c34, roughness: 0.6, metalness: 0.5 });
    const cabMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.4, metalness: 0.3 });

    const bed = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.45, 12.2), darkMat);
    bed.position.set(tx, 1.38, tz);
    bed.castShadow = true;
    bed.receiveShadow = true;
    this.scene.add(bed);

    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.7, 2.7, 2.6), cabMat);
    cab.position.set(tx, 1.65, tz - 7.5);
    cab.castShadow = true;
    this.scene.add(cab);
    this._addCollider(tx - 1.8, tx + 1.8, tz - 8.9, tz + 6.3);

    this.platforms.push({ x: tx, z: tz, halfW: 1.7, halfD: 6.1, topY: 1.6 });

    const whTex = createContainerTextures('#44505c');
    const whMat = new THREE.MeshStandardMaterial({
      map: whTex.map, bumpMap: whTex.bumpMap, bumpScale: 0.05, roughness: 0.65
    });
    this._addBuilding(-118, 76, 24, 13, 38, whMat);

    // 荷下ろし指定枠2箇所（停車枠(-66,80)から東側へ距離12.5m / 12.5m）
    this._createTargetZone('nanko', 'nanko_red', -55, 0, 84, 3.8, 6.8, 0xf0b429);
    this._createTargetZone('nanko', 'nanko_blue', -55, 0, 75, 3.8, 6.8, 0x38bdf8);

    // トレーラー上のコンテナ2基（停車枠(-66,80)から距離12.4m / 12.4m）
    const redCont = createContainerTextures('#992b24');
    this._addCargo({
      name: '赤コンテナ',
      areaId: 'nanko',
      tag: 'nanko_red',
      pairColor: 0xf0b429,
      isMissionCargo: true,
      mass: 6.5,
      size: new THREE.Vector3(2.4, 2.4, 5.2),
      pos: new THREE.Vector3(tx, 1.6 + 1.2, tz + 3.0),
      material: new THREE.MeshStandardMaterial({
        map: redCont.map, bumpMap: redCont.bumpMap, bumpScale: 0.06, roughness: 0.58, metalness: 0.3
      })
    });

    const blueCont = createContainerTextures('#1f4d78');
    this._addCargo({
      name: '青コンテナ',
      areaId: 'nanko',
      tag: 'nanko_blue',
      pairColor: 0x38bdf8,
      isMissionCargo: true,
      mass: 6.2,
      size: new THREE.Vector3(2.4, 2.4, 5.2),
      pos: new THREE.Vector3(tx, 1.6 + 1.2, tz - 3.0),
      material: new THREE.MeshStandardMaterial({
        map: blueCont.map, bumpMap: blueCont.bumpMap, bumpScale: 0.06, roughness: 0.58, metalness: 0.3
      })
    });
  }

  _buildYumeshimaSandbox() {
    // 夢洲ベスト停車枠: (64, 80)
    this._createParkingZone('yumeshima', 64, 80, -2.35);

    const steelMat = new THREE.MeshStandardMaterial({
      map: createMetalTexture('#3c444d'), roughness: 0.5, metalness: 0.7
    });
    const deckMat = new THREE.MeshStandardMaterial({
      map: createConcreteTextures(2, 2).map, roughness: 0.85
    });

    // 自由積上用・鉄骨架台（高さ5m・停車枠(64,80)から距離14.1m）
    const sx = 74;
    const sz = 90;
    const plat = new THREE.Mesh(new THREE.BoxGeometry(9, 0.5, 9), deckMat);
    plat.position.set(sx, 5.0, sz);
    plat.castShadow = true;
    plat.receiveShadow = true;
    this.scene.add(plat);

    [[-4.0, -4.0], [4.0, -4.0], [-4.0, 4.0], [4.0, 4.0]].forEach(([dx, dz]) => {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.45, 5.0, 0.45), steelMat);
      col.position.set(sx + dx, 2.5, sz + dz);
      col.castShadow = true;
      this.scene.add(col);
    });
    this.platforms.push({ x: sx, z: sz, halfW: 4.5, halfD: 4.5, topY: 5.25 });

    const conc = createConcreteTextures(1, 1);
    const blockMat = new THREE.MeshStandardMaterial({
      map: conc.map, bumpMap: conc.bumpMap, bumpScale: 0.04, roughness: 0.85
    });
    [
      new THREE.Vector3(56, 0.8, 88),
      new THREE.Vector3(60, 0.8, 91),
      new THREE.Vector3(64, 0.8, 92)
    ].forEach((p, idx) => {
      this._addCargo({
        name: `自由ブロック${idx + 1}`,
        areaId: 'yumeshima',
        tag: `yume_b${idx}`,
        pairColor: 0xe0a419,
        isMissionCargo: false,
        mass: 3.5,
        size: new THREE.Vector3(2.2, 1.6, 2.2),
        pos: p,
        material: blockMat
      });
    });

    const greenCont = createContainerTextures('#25603e');
    this._addCargo({
      name: '緑コンテナ',
      areaId: 'yumeshima',
      tag: 'yume_c1',
      pairColor: 0x4ade80,
      isMissionCargo: false,
      mass: 6.0,
      size: new THREE.Vector3(4.8, 2.2, 2.2),
      pos: new THREE.Vector3(75, 1.1, 76),
      material: new THREE.MeshStandardMaterial({
        map: greenCont.map, bumpMap: greenCont.bumpMap, bumpScale: 0.06, roughness: 0.6
      })
    });

    const orangeCont = createContainerTextures('#b45309');
    this._addCargo({
      name: '橙コンテナ',
      areaId: 'yumeshima',
      tag: 'yume_c2',
      pairColor: 0xf59e0b,
      isMissionCargo: false,
      mass: 5.5,
      size: new THREE.Vector3(4.8, 2.2, 2.2),
      pos: new THREE.Vector3(53, 1.1, 82),
      material: new THREE.MeshStandardMaterial({
        map: orangeCont.map, bumpMap: orangeCont.bumpMap, bumpScale: 0.06, roughness: 0.6
      })
    });
  }

  _buildOsakaLandmarks() {
    const towerGroup = new THREE.Group();
    towerGroup.position.set(16, 0, -148);
    const towerMat = new THREE.MeshStandardMaterial({ color: 0xbec7d1, roughness: 0.45, metalness: 0.65 });
    const blueAccent = new THREE.MeshStandardMaterial({ color: 0x2563eb, emissive: 0x1d4ed8, emissiveIntensity: 0.35 });

    const baseLegs = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 9.5, 22, 4), towerMat);
    baseLegs.position.y = 11;
    baseLegs.rotation.y = Math.PI / 4;
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(6.5, 38, 6.5), towerMat);
    shaft.position.y = 40;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(12, 9, 12), blueAccent);
    deck.position.y = 62;
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 2.2, 22, 8), towerMat);
    spire.position.y = 77;
    towerGroup.add(baseLegs, shaft, deck, spire);
    this.scene.add(towerGroup);

    const sunTower = new THREE.Group();
    sunTower.position.set(138, 0, 136);
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xeae6df, roughness: 0.8 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xd99b1e, roughness: 0.3, metalness: 0.8 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.65 });

    const body = new THREE.Mesh(new THREE.ConeGeometry(8.5, 42, 16), whiteMat);
    body.position.y = 21;
    const wings = new THREE.Mesh(new THREE.BoxGeometry(36, 4.2, 3.2), whiteMat);
    wings.position.y = 29;
    const sunFace = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.2, 1.2, 16), goldMat);
    sunFace.rotation.x = Math.PI / 2;
    sunFace.position.set(0, 42, -0.5);
    const centerEmblem = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.5, 1.2, 16), redMat);
    centerEmblem.rotation.x = Math.PI / 2;
    centerEmblem.position.set(0, 26, -4.5);
    sunTower.add(body, wings, sunFace, centerEmblem);
    this.scene.add(sunTower);

    const gantryMat = new THREE.MeshStandardMaterial({ color: 0xc23b22, roughness: 0.48, metalness: 0.45 });
    [-98, -56].forEach((gx) => {
      const g = new THREE.Group();
      g.position.set(gx, 0, 114);
      [[-5, -4], [5, -4], [-5, 4], [5, 4]].forEach(([dx, dz]) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(1.1, 32, 1.1), gantryMat);
        leg.position.set(dx, 16, dz);
        g.add(leg);
      });
      const boom = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.2, 42), gantryMat);
      boom.position.set(0, 29, 8);
      const cross = new THREE.Mesh(new THREE.BoxGeometry(12, 2.0, 2.0), gantryMat);
      cross.position.set(0, 31, 0);
      g.add(boom, cross);
      this.scene.add(g);
    });
  }

  _addCargo({ name, areaId, tag, pairColor, isMissionCargo, mass, size, pos, material }) {
    const group = new THREE.Group();
    group.position.copy(pos);

    const body = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), material);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    // 荷物の周囲にペア色の識別バンド（視界を邪魔せず対象荷物を明確化）
    const bandMat = new THREE.MeshStandardMaterial({
      color: pairColor,
      emissive: pairColor,
      emissiveIntensity: isMissionCargo ? 0.35 : 0.1,
      roughness: 0.35
    });
    const band = new THREE.Mesh(
      new THREE.BoxGeometry(size.x + 0.08, 0.22, size.z + 0.08),
      bandMat
    );
    band.position.y = size.y * 0.5 - 0.14;
    group.add(band);

    // 大きめの吊りリング（ペア色＋未クリア時は点滅、玉掛可能時は緑点灯）
    const ringMat = new THREE.MeshStandardMaterial({
      color: pairColor,
      emissive: pairColor,
      emissiveIntensity: 0.4,
      roughness: 0.25,
      metalness: 0.5
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.085, 10, 18), ringMat);
    ring.position.set(0, size.y * 0.5 + 0.3, 0);
    group.add(ring);

    this.scene.add(group);

    let isCandidate = false;
    const cargoObj = {
      name,
      areaId,
      tag,
      pairColor,
      isMissionCargo,
      completed: false,
      mass,
      size,
      initialPos: pos.clone(),
      mesh: group,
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
    if (x < -38 && z < -32) return 'umeda';
    if (x > 38 && z < 36) return 'dotonbori';
    if (x < -38 && z > 36) return 'nanko';
    if (x > 38 && z > 36) return 'yumeshima';
    return 'midosuji';
  }

  getAreaName(areaId) {
    return this.spawnPoints[areaId]?.name || '御堂筋';
  }

  getSpawnPoint(areaId) {
    return this.spawnPoints[areaId] || this.spawnPoints.midosuji;
  }

  getWindAt(x, z, time) {
    const area = this.getAreaAt(x, z);
    if (area === 'dotonbori') {
      const speed = 6.8 + Math.sin(time * 0.65) * 2.8 + Math.cos(time * 1.4) * 0.9;
      return { wx: speed * 0.45, wz: speed * 0.89, speed };
    }
    if (area === 'nanko') {
      const speed = 2.6 + Math.sin(time * 0.5) * 1.0;
      return { wx: speed * 0.7, wz: -speed * 0.7, speed };
    }
    if (area === 'umeda') {
      const speed = 1.5 + Math.sin(time * 0.4) * 0.6;
      return { wx: speed, wz: 0, speed };
    }
    return { wx: 0, wz: 0, speed: 0 };
  }

  resolveDriveCollision(x, z, radius = 2.3) {
    const limit = 148;
    let nx = THREE.MathUtils.clamp(x, -limit, limit);
    let nz = THREE.MathUtils.clamp(z, -limit, limit);
    let hit = (nx !== x || nz !== z);

    for (const c of this.colliders) {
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
      const radX = c.size.x * 0.48;
      const radZ = c.size.z * 0.48;
      if (dx < Math.max(radX, radZ) && dz < Math.max(radX, radZ)) {
        const top = c.mesh.position.y + c.size.y * 0.5;
        if (top > maxH) maxH = top;
      }
    }
    return maxH;
  }

  updateMissions(dt, currentArea, mode, attachedCargo, notify) {
    const nanko = this.missions.nanko;
    if (currentArea === 'nanko' && !nanko.cleared && !nanko.failed) {
      if (!nanko.timerActive && (mode === 'work' || attachedCargo)) {
        nanko.timerActive = true;
      }
      if (nanko.timerActive) {
        nanko.timeLeft = Math.max(0, nanko.timeLeft - dt);
        if (nanko.timeLeft <= 0) {
          nanko.failed = true;
          nanko.timerActive = false;
          notify('時間切れ：戻すボタンで再挑戦できます', false);
        }
      }
    }

    const counts = { umeda: 0, dotonbori: 0, nanko: 0 };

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
        if (z.areaId === 'umeda' && cargo.lastImpactSpeed > this.missions.umeda.precisionLimit) {
          z.completed = false;
          cargo.completed = false;
          if (!cargo.warnedImpact) {
            cargo.warnedImpact = true;
            notify('着地衝撃が大きいです：吊り直して静かに置いて下さい', false);
          }
        } else {
          z.completed = true;
          cargo.completed = true;
          counts[z.areaId]++;
        }
      } else {
        z.completed = false;
        cargo.completed = false;
      }
    }

    ['umeda', 'dotonbori', 'nanko'].forEach((areaId) => {
      const m = this.missions[areaId];
      m.done = counts[areaId];
      if (!m.cleared && m.done >= m.total && !(areaId === 'nanko' && m.failed)) {
        m.cleared = true;
        if (areaId === 'nanko') m.timerActive = false;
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
        c.warnedImpact = false;
      }
    }
    const m = this.missions[areaId];
    if (m && !m.sandbox) {
      m.done = 0;
      m.cleared = false;
      if (areaId === 'nanko') {
        m.timerActive = false;
        m.timeLeft = 120.0;
        m.failed = false;
      }
    }
  }
}
