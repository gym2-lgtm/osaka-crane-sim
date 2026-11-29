import * as THREE from 'three';
import {
  createAsphaltTextures,
  createRoadTextures,
  createConcreteTextures,
  createBuildingFacadeTextures,
  createWaterTexture,
  createSignboardTexture,
  createContainerTextures,
  createHazardTexture,
  createMetalTexture
} from './textures.js';

export class OsakaCityWorld {
  constructor(scene) {
    this.scene = scene;
    this.cargos = [];
    this.zones = [];
    this.platforms = [];
    this.colliders = [];
    this.waterMeshes = [];

    // 課題状態管理
    this.missions = {
      umeda: {
        title: '梅田 高層現場',
        desc: '鉄骨と空調機を高さ8mの屋上枠へ静かに設置',
        total: 2,
        done: 0,
        cleared: false,
        precisionLimit: 1.8
      },
      dotonbori: {
        title: '道頓堀 川沿い現場',
        desc: '強い横風に耐え、橋梁鋼材と看板枠を据付',
        total: 2,
        done: 0,
        cleared: false
      },
      nanko: {
        title: '南港 コンテナ埠頭',
        desc: '120秒以内にコンテナ2基を指定枠へ連続荷下ろし',
        total: 2,
        done: 0,
        cleared: false,
        timerActive: false,
        timeLeft: 120.0,
        failed: false
      },
      yumeshima: {
        title: '夢洲 自由広場',
        desc: '制限なし・自由に積み上げや荷振れ止めを練習',
        total: 0,
        done: 0,
        cleared: false,
        sandbox: true
      }
    };

    // 各エリアのスポーン位置
    this.spawnPoints = {
      midosuji: { x: 0, z: 24, heading: 0, name: '御堂筋' },
      umeda: { x: -64, z: -64, heading: 0.72, name: '梅田現場' },
      dotonbori: { x: 64, z: -22, heading: -Math.PI / 2, name: '道頓堀' },
      nanko: { x: -66, z: 76, heading: 2.35, name: '南港埠頭' },
      yumeshima: { x: 60, z: 66, heading: -2.4, name: '夢洲広場' }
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

    // 自車追従の太陽光シャドウ（高解像度かつ広域対応）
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

  updateEnvironment(dt) {
    // 水面の穏やかな流れ表現
    for (const w of this.waterMeshes) {
      w.material.map.offset.y += dt * 0.04;
    }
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

  _createTargetZone(areaId, cargoTag, x, y, z, w, d, colorHex) {
    const group = new THREE.Group();
    group.position.set(x, y + 0.04, z);

    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    const t = 0.24;
    const top = new THREE.Mesh(new THREE.PlaneGeometry(w, t), mat);
    top.position.z = -d / 2;
    const bottom = new THREE.Mesh(new THREE.PlaneGeometry(w, t), mat);
    bottom.position.z = d / 2;
    const left = new THREE.Mesh(new THREE.PlaneGeometry(t, d), mat);
    left.position.x = -w / 2;
    const right = new THREE.Mesh(new THREE.PlaneGeometry(t, d), mat);
    right.position.x = w / 2;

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
      baseColor: colorHex,
      completed: false
    });
  }

  _buildBaseAndRoads() {
    // ベース舗装地面（340m × 340m）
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

    // 御堂筋（南北メイン大通り：幅22m × 長さ280m）
    const roadNS = new THREE.MeshStandardMaterial({
      map: createRoadTextures(22), roughness: 0.82
    });
    const midosuji = new THREE.Mesh(new THREE.PlaneGeometry(22, 280), roadNS);
    midosuji.rotation.x = -Math.PI / 2;
    midosuji.position.set(0, 0.02, 0);
    midosuji.receiveShadow = true;
    this.scene.add(midosuji);

    // 東西連絡大通り（中央大通イメージ：幅18m × 長さ240m）
    const roadEW = new THREE.MeshStandardMaterial({
      map: createRoadTextures(18), roughness: 0.82
    });
    const eastWest = new THREE.Mesh(new THREE.PlaneGeometry(18, 240), roadEW);
    eastWest.rotation.x = -Math.PI / 2;
    eastWest.rotation.z = Math.PI / 2;
    eastWest.position.set(0, 0.025, 0);
    eastWest.receiveShadow = true;
    this.scene.add(eastWest);

    // 各現場へのアクセス道路
    const subRoadMat = new THREE.MeshStandardMaterial({ color: 0x2c3036, roughness: 0.9 });
    const accessRoads = [
      { x: -64, z: -32, w: 12, d: 64 }, // 梅田アクセス
      { x: -66, z: 36, w: 12, d: 72 },  // 南港アクセス
      { x: 60, z: 34, w: 12, d: 68 }    // 夢洲アクセス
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
    // 御堂筋のイチョウ並木（InstancedMeshで超軽量描画）
    const treePositions = [];
    for (let z = -112; z <= 112; z += 14) {
      if (Math.abs(z) < 16) continue; // 東西交差点を開ける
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

    // 御堂筋沿いのオフィスビル群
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
      // 御堂筋西側
      { x: -28, z: -36, w: 18, h: 32, d: 20, m: bMatA },
      { x: -28, z: -64, w: 18, h: 42, d: 20, m: bMatC },
      { x: -28, z: -96, w: 18, h: 38, d: 22, m: bMatB },
      { x: -28, z: 36, w: 18, h: 28, d: 20, m: bMatB },
      { x: -28, z: 68, w: 18, h: 24, d: 20, m: bMatA },
      // 御堂筋東側
      { x: 28, z: -38, w: 18, h: 34, d: 22, m: bMatC },
      { x: 28, z: -70, w: 18, h: 44, d: 20, m: bMatA },
      { x: 28, z: -100, w: 18, h: 30, d: 20, m: bMatB },
      { x: 28, z: 36, w: 18, h: 26, d: 20, m: bMatA },
      { x: 28, z: 68, w: 18, h: 22, d: 20, m: bMatB }
    ];
    buildings.forEach((b) => this._addBuilding(b.x, b.z, b.w, b.h, b.d, b.m));
  }

  _buildUmedaBooth() {
    // ブース1：梅田 高層ビル建設現場（北西エリア）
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

    // 建設中ビル躯体（高さ8.0mの屋上プラットフォーム）
    const px = -80;
    const pz = -80;
    const pw = 14;
    const pd = 14;
    const ph = 8.0;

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

    // 屋上周囲の警戒縁
    const rim = new THREE.Mesh(new THREE.BoxGeometry(pw + 0.2, 0.35, pd + 0.2), hazardMat);
    rim.position.set(px, ph - 0.25, pz);
    this.scene.add(rim);

    // 鉄骨柱4本
    [[-6.5, -6.5], [6.5, -6.5], [-6.5, 6.5], [6.5, 6.5]].forEach(([dx, dz]) => {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.5, ph + 1.2, 0.5), steelMat);
      col.position.set(px + dx, (ph + 1.2) * 0.5, pz + dz);
      col.castShadow = true;
      this.scene.add(col);
    });

    this.platforms.push({ x: px, z: pz, halfW: pw * 0.5, halfD: pd * 0.5, topY: ph });

    // 周囲の梅田高層ビル群（圧迫感と都市感）
    const tallMat = new THREE.MeshStandardMaterial({
      map: createBuildingFacadeTextures('#232d3a', '#6389ab', 8, 18), roughness: 0.4, metalness: 0.4
    });
    this._addBuilding(-112, -88, 22, 62, 22, tallMat);
    this._addBuilding(-84, -116, 26, 54, 18, tallMat);
    this._addBuilding(-112, -52, 20, 46, 20, tallMat);

    // 屋上ターゲット枠2箇所
    this._createTargetZone('umeda', 'umeda_steel', px - 3.2, ph, pz + 1.5, 6.6, 2.8, 0xf0b429);
    this._createTargetZone('umeda', 'umeda_hvac', px + 3.4, ph, pz - 2.0, 4.4, 4.2, 0x38bdf8);

    // 梅田の荷物2点（地上待機）
    this._addCargo({
      name: '鉄骨ユニット',
      areaId: 'umeda',
      tag: 'umeda_steel',
      mass: 4.5,
      size: new THREE.Vector3(5.6, 1.0, 1.4),
      pos: new THREE.Vector3(-70, 0.5, -56),
      material: new THREE.MeshStandardMaterial({
        map: createMetalTexture('#5d6b78'), roughness: 0.35, metalness: 0.8
      })
    });

    this._addCargo({
      name: '大型空調機',
      areaId: 'umeda',
      tag: 'umeda_hvac',
      mass: 3.8,
      size: new THREE.Vector3(3.2, 2.0, 2.6),
      pos: new THREE.Vector3(-56, 1.0, -74),
      material: new THREE.MeshStandardMaterial({
        map: createMetalTexture('#c2cbd4'), roughness: 0.45, metalness: 0.45
      })
    });
  }

  _buildDotonboriBooth() {
    // ブース2：道頓堀・中之島 川沿い現場（東エリア・横風ギミック）
    const waterTex = createWaterTexture(4, 24);
    const waterMat = new THREE.MeshStandardMaterial({
      map: waterTex, roughness: 0.22, metalness: 0.35
    });
    const river = new THREE.Mesh(new THREE.PlaneGeometry(34, 260), waterMat);
    river.rotation.x = -Math.PI / 2;
    river.position.set(100, -0.35, -10);
    this.scene.add(river);
    this.waterMeshes.push(river);

    // 川への転落防止コライダー（西岸 X >= 81.5）
    this._addCollider(81.5, 118, -140, 120);

    // コンクリート護岸（西岸・東岸）
    const conc = createConcreteTextures(12, 1);
    const wallMat = new THREE.MeshStandardMaterial({ map: conc.map, roughness: 0.85 });
    const westBank = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.4, 250), wallMat);
    westBank.position.set(82.5, 0.3, -10);
    westBank.receiveShadow = true;
    this.scene.add(westBank);

    const eastBank = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.4, 250), wallMat);
    eastBank.position.set(117.5, 0.3, -10);
    this.scene.add(eastBank);

    // 東岸の道頓堀商業ビル＋カラフル幾何学看板群（完全自作テクスチャ）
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

    // 川沿いの橋梁架台（高さ4.5m）
    const bx = 81;
    const bz = -32;
    const bh = 4.5;
    const deckMat = new THREE.MeshStandardMaterial({
      map: createConcreteTextures(2, 2).map, roughness: 0.85
    });
    const bridgeDeck = new THREE.Mesh(new THREE.BoxGeometry(10, 0.6, 12), deckMat);
    bridgeDeck.position.set(bx, bh - 0.3, bz);
    bridgeDeck.castShadow = true;
    bridgeDeck.receiveShadow = true;
    this.scene.add(bridgeDeck);

    const pierMat = new THREE.MeshStandardMaterial({ color: 0x525a64, roughness: 0.85 });
    [[-3.5, -4.5], [3.5, -4.5], [-3.5, 4.5], [3.5, 4.5]].forEach(([dx, dz]) => {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(0.9, bh, 0.9), pierMat);
      pier.position.set(bx + dx, bh * 0.5, bz + dz);
      pier.castShadow = true;
      this.scene.add(pier);
    });
    this.platforms.push({ x: bx, z: bz, halfW: 5.0, halfD: 6.0, topY: bh });

    // ターゲット枠2箇所（橋梁架台上＋川沿い看板基礎）
    this._createTargetZone('dotonbori', 'doton_girder', bx, bh, bz, 4.0, 7.6, 0xf0b429);
    this._createTargetZone('dotonbori', 'doton_sign', 76, 0, -10, 4.4, 6.2, 0x38bdf8);

    // 道頓堀の荷物2点
    this._addCargo({
      name: '橋梁鋼材',
      areaId: 'dotonbori',
      tag: 'doton_girder',
      mass: 5.5,
      size: new THREE.Vector3(1.6, 1.2, 6.4),
      pos: new THREE.Vector3(58, 0.6, -34),
      material: new THREE.MeshStandardMaterial({
        map: createMetalTexture('#355c7d'), roughness: 0.4, metalness: 0.75
      })
    });

    this._addCargo({
      name: '大型看板枠',
      areaId: 'dotonbori',
      tag: 'doton_sign',
      mass: 3.2,
      size: new THREE.Vector3(1.4, 2.8, 5.2),
      pos: new THREE.Vector3(58, 1.4, -10),
      material: new THREE.MeshStandardMaterial({
        map: createSignboardTexture('#b91c1c', '#f59e0b', '大阪施工'),
        roughness: 0.4
      })
    });
  }

  _buildNankoBooth() {
    // ブース3：南港 コンテナ埠頭（南西エリア・120秒タイムアタック）
    const seaTex = createWaterTexture(12, 6);
    const seaMat = new THREE.MeshStandardMaterial({
      map: seaTex, roughness: 0.25, metalness: 0.35
    });
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(180, 70), seaMat);
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(-70, -0.4, 146);
    this.scene.add(sea);
    this.waterMeshes.push(sea);

    // 岸壁ライン（Z >= 111.5 は進入不可）
    this._addCollider(-160, 20, 111.5, 160);
    const quayMat = new THREE.MeshStandardMaterial({
      map: createHazardTexture(18, 1), roughness: 0.6
    });
    const quayEdge = new THREE.Mesh(new THREE.BoxGeometry(140, 0.4, 1.0), quayMat);
    quayEdge.position.set(-80, 0.2, 111.5);
    this.scene.add(quayEdge);

    // 大型フラットベッドトレーラー（荷台高さ1.6m）
    const tx = -80;
    const tz = 68;
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x262c34, roughness: 0.6, metalness: 0.5 });
    const cabMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.4, metalness: 0.3 });

    const bed = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.45, 3.2), darkMat);
    bed.position.set(tx, 1.38, tz);
    bed.castShadow = true;
    bed.receiveShadow = true;
    this.scene.add(bed);

    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.7, 2.7), cabMat);
    cab.position.set(tx - 7.1, 1.65, tz);
    cab.castShadow = true;
    this.scene.add(cab);
    this._addCollider(tx - 8.5, tx + 5.8, tz - 1.8, tz + 1.8);

    this.platforms.push({ x: tx, z: tz, halfW: 5.8, halfD: 1.7, topY: 1.6 });

    // 埠頭倉庫（背景）
    const whTex = createContainerTextures('#44505c');
    const whMat = new THREE.MeshStandardMaterial({
      map: whTex.map, bumpMap: whTex.bumpMap, bumpScale: 0.05, roughness: 0.65
    });
    this._addBuilding(-118, 72, 24, 13, 38, whMat);

    // 指定荷下ろし枠2箇所
    this._createTargetZone('nanko', 'nanko_red', -80, 0, 92, 6.8, 3.6, 0xf0b429);
    this._createTargetZone('nanko', 'nanko_blue', -62, 0, 92, 6.8, 3.6, 0x38bdf8);

    // 南港コンテナ2基（トレーラー上＋待機ヤード）
    const redCont = createContainerTextures('#992b24');
    this._addCargo({
      name: '赤コンテナ',
      areaId: 'nanko',
      tag: 'nanko_red',
      mass: 7.5,
      size: new THREE.Vector3(5.4, 2.4, 2.4),
      pos: new THREE.Vector3(tx - 2.2, 1.6 + 1.2, tz),
      material: new THREE.MeshStandardMaterial({
        map: redCont.map, bumpMap: redCont.bumpMap, bumpScale: 0.06, roughness: 0.58, metalness: 0.3
      })
    });

    const blueCont = createContainerTextures('#1f4d78');
    this._addCargo({
      name: '青コンテナ',
      areaId: 'nanko',
      tag: 'nanko_blue',
      mass: 6.8,
      size: new THREE.Vector3(5.4, 2.4, 2.4),
      pos: new THREE.Vector3(tx + 3.4, 1.6 + 1.2, tz),
      material: new THREE.MeshStandardMaterial({
        map: blueCont.map, bumpMap: blueCont.bumpMap, bumpScale: 0.06, roughness: 0.58, metalness: 0.3
      })
    });
  }

  _buildYumeshimaSandbox() {
    // 夢洲 自由広場（南東エリア・サンドボックス）
    const steelMat = new THREE.MeshStandardMaterial({
      map: createMetalTexture('#3c444d'), roughness: 0.5, metalness: 0.7
    });
    const deckMat = new THREE.MeshStandardMaterial({
      map: createConcreteTextures(2, 2).map, roughness: 0.85
    });

    // 自由積上用・鉄骨架台（高さ5m）
    const sx = 78;
    const sz = 92;
    const plat = new THREE.Mesh(new THREE.BoxGeometry(10, 0.5, 10), deckMat);
    plat.position.set(sx, 5.0, sz);
    plat.castShadow = true;
    plat.receiveShadow = true;
    this.scene.add(plat);

    [[-4.5, -4.5], [4.5, -4.5], [-4.5, 4.5], [4.5, 4.5]].forEach(([dx, dz]) => {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.45, 5.0, 0.45), steelMat);
      col.position.set(sx + dx, 2.5, sz + dz);
      col.castShadow = true;
      this.scene.add(col);
    });
    this.platforms.push({ x: sx, z: sz, halfW: 5.0, halfD: 5.0, topY: 5.25 });

    // 積み上げブロック×3・コンテナ×2・鉄骨×1
    const conc = createConcreteTextures(1, 1);
    const blockMat = new THREE.MeshStandardMaterial({
      map: conc.map, bumpMap: conc.bumpMap, bumpScale: 0.04, roughness: 0.85
    });
    [
      new THREE.Vector3(64, 0.8, 82),
      new THREE.Vector3(68, 0.8, 82),
      new THREE.Vector3(66, 0.8, 86)
    ].forEach((p, idx) => {
      this._addCargo({
        name: `自由ブロック${idx + 1}`,
        areaId: 'yumeshima',
        tag: `yume_b${idx}`,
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
      mass: 6.2,
      size: new THREE.Vector3(4.8, 2.2, 2.2),
      pos: new THREE.Vector3(54, 1.1, 86),
      material: new THREE.MeshStandardMaterial({
        map: greenCont.map, bumpMap: greenCont.bumpMap, bumpScale: 0.06, roughness: 0.6
      })
    });

    const orangeCont = createContainerTextures('#b45309');
    this._addCargo({
      name: '橙コンテナ',
      areaId: 'yumeshima',
      tag: 'yume_c2',
      mass: 5.8,
      size: new THREE.Vector3(4.8, 2.2, 2.2),
      pos: new THREE.Vector3(74, 1.1, 74),
      material: new THREE.MeshStandardMaterial({
        map: orangeCont.map, bumpMap: orangeCont.bumpMap, bumpScale: 0.06, roughness: 0.6
      })
    });

    this._addCargo({
      name: '長尺鉄骨',
      areaId: 'yumeshima',
      tag: 'yume_s1',
      mass: 4.0,
      size: new THREE.Vector3(6.8, 0.8, 1.2),
      pos: new THREE.Vector3(62, 0.4, 96),
      material: new THREE.MeshStandardMaterial({
        map: createMetalTexture('#636e7a'), roughness: 0.35, metalness: 0.8
      })
    });
  }

  _buildOsakaLandmarks() {
    // 1. 通天閣風タワーシルエット（北側遠景）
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

    // 2. 太陽の塔風モニュメント（南東遠景）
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

    // 3. 南港ガントリークレーン（南西岸壁に2基）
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

  _addCargo({ name, areaId, tag, mass, size, pos, material }) {
    const group = new THREE.Group();
    group.position.copy(pos);

    const body = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), material);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    const ringMat = new THREE.MeshStandardMaterial({
      color: 0xe0a419, roughness: 0.3, metalness: 0.7, emissive: 0x000000
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.055, 8, 16), ringMat);
    ring.position.set(0, size.y * 0.5 + 0.18, 0);
    group.add(ring);

    this.scene.add(group);

    this.cargos.push({
      name,
      areaId,
      tag,
      mass,
      size,
      initialPos: pos.clone(),
      mesh: group,
      vel: new THREE.Vector3(),
      attached: false,
      lastImpactSpeed: 0,
      setHighlight: (active) => {
        ringMat.emissive.setHex(active ? 0x16a34a : 0x000000);
        ringMat.color.setHex(active ? 0x4ade80 : 0xe0a419);
      }
    });
  }

  // エリア判定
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

  // エリア別の横風（道頓堀は強い突風あり）
  getWindAt(x, z, time) {
    const area = this.getAreaAt(x, z);
    if (area === 'dotonbori') {
      const speed = 7.8 + Math.sin(time * 0.65) * 3.2 + Math.cos(time * 1.4) * 1.1;
      return { wx: speed * 0.45, wz: speed * 0.89, speed };
    }
    if (area === 'nanko') {
      const speed = 3.2 + Math.sin(time * 0.5) * 1.2;
      return { wx: speed * 0.7, wz: -speed * 0.7, speed };
    }
    if (area === 'umeda') {
      const speed = 1.8 + Math.sin(time * 0.4) * 0.8;
      return { wx: speed, wz: 0, speed };
    }
    return { wx: 0, wz: 0, speed: 0 };
  }

  // 走行時の建物・河川衝突回避
  resolveDriveCollision(x, z, radius = 2.4) {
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

  // 支持面の高さ取得（地面・ビル屋上・架台・トレーラー・他の荷物）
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

  // 課題判定の更新
  updateMissions(dt, currentArea, mode, attachedCargo, notify) {
    // 南港タイムアタック開始・カウントダウン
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
          notify('時間切れ：資材戻すボタンで再挑戦できます', false);
        }
      }
    }

    // 各ターゲット枠の達成チェック
    const counts = { umeda: 0, dotonbori: 0, nanko: 0 };

    for (const z of this.zones) {
      const cargo = this.cargos.find((c) => c.tag === z.cargoTag);
      if (!cargo || cargo.attached) {
        z.completed = false;
        z.mat.color.setHex(z.baseColor);
        continue;
      }

      const cx = cargo.mesh.position.x;
      const cz = cargo.mesh.position.z;
      const bottomY = cargo.mesh.position.y - cargo.size.y * 0.5;
      const inXY = Math.abs(cx - z.x) < z.w * 0.5 && Math.abs(cz - z.z) < z.d * 0.5;
      const onSurface = Math.abs(bottomY - z.y) < 0.45 && cargo.vel.lengthSq() < 0.02;

      if (inXY && onSurface) {
        // 梅田は精密着地チェック
        if (z.areaId === 'umeda' && cargo.lastImpactSpeed > this.missions.umeda.precisionLimit) {
          z.completed = false;
          z.mat.color.setHex(0xef4444);
          if (!cargo.warnedImpact) {
            cargo.warnedImpact = true;
            notify('着地衝撃が大きすぎます：吊り直して静かに置いて下さい', false);
          }
        } else {
          z.completed = true;
          z.mat.color.setHex(0x22c55e);
          counts[z.areaId]++;
        }
      } else {
        z.completed = false;
        z.mat.color.setHex(z.baseColor);
      }
    }

    // クリア確定チェック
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

  // 該当エリアの資材と課題をリセット
  resetAreaCargos(areaId) {
    for (const c of this.cargos) {
      if (c.areaId === areaId) {
        c.attached = false;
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
