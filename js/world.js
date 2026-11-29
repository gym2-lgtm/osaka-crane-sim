import * as THREE from 'three';
import {
  createAsphaltTextures,
  createConcreteTextures,
  createContainerTextures,
  createHazardTexture,
  createMetalTexture
} from './textures.js';

export class TestYardWorld {
  constructor(scene) {
    this.scene = scene;
    this.cargos = [];
    this.zones = [];

    this._setupAtmosphere();
    this._buildGroundAndMarkings();
    this._buildIndustrialStructures();
    this._buildCargos();
  }

  _setupAtmosphere() {
    this.scene.background = new THREE.Color(0x9cb4c9);
    this.scene.fog = new THREE.FogExp2(0x9cb4c9, 0.0062);

    // 半球光（空の青＋地面の照り返し）
    const hemi = new THREE.HemisphereLight(0xdceeff, 0x3b3f45, 0.85);
    this.scene.add(hemi);

    // 太陽光（リアルタイム影）
    const sun = new THREE.DirectionalLight(0xfff5e4, 2.2);
    sun.position.set(45, 72, 32);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 200;
    const d = 68;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);
  }

  _buildGroundAndMarkings() {
    const asphalt = createAsphaltTextures(36);
    const groundMat = new THREE.MeshStandardMaterial({
      map: asphalt.map,
      bumpMap: asphalt.bumpMap,
      bumpScale: 0.06,
      roughness: 0.88,
      metalness: 0.05
    });

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // 精密着地ターゲット枠（テスト用ブース）
    this._createTargetZone(-12, -16, 7.0, 4.2, 0xf0b429, '着地枠A');
    this._createTargetZone(14, -22, 6.0, 6.0, 0x38bdf8, '積上エリア');
  }

  _createTargetZone(x, z, w, d, colorHex, label) {
    const group = new THREE.Group();
    group.position.set(x, 0.02, z);

    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    const t = 0.22;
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
    this.zones.push({ x, z, w, d, label });
  }

  _buildIndustrialStructures() {
    const concrete = createConcreteTextures(6, 1);
    const wallMat = new THREE.MeshStandardMaterial({
      map: concrete.map, bumpMap: concrete.bumpMap, bumpScale: 0.04, roughness: 0.85
    });

    // ヤード外周のコンクリート擁壁（±58m）
    const wallH = 4.2;
    const wallDefs = [
      { x: 0, z: -58, w: 118, d: 1.2 },
      { x: 0, z: 58, w: 118, d: 1.2 },
      { x: -58, z: 0, w: 1.2, d: 118 },
      { x: 58, z: 0, w: 1.2, d: 118 }
    ];
    wallDefs.forEach((wd) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(wd.w, wallH, wd.d), wallMat);
      mesh.position.set(wd.x, wallH / 2, wd.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    });

    // 工業用倉庫（奥側）
    const whTex = createContainerTextures('#46525e');
    const whMat = new THREE.MeshStandardMaterial({
      map: whTex.map, bumpMap: whTex.bumpMap, bumpScale: 0.05, roughness: 0.65, metalness: 0.3
    });
    const warehouse = new THREE.Mesh(new THREE.BoxGeometry(28, 12, 16), whMat);
    warehouse.position.set(-22, 6, -42);
    warehouse.castShadow = true;
    warehouse.receiveShadow = true;
    this.scene.add(warehouse);

    // 工業用大型サイロ・タンク群（右側奥）
    const siloMat = new THREE.MeshStandardMaterial({
      map: createMetalTexture('#8d99a6'), roughness: 0.45, metalness: 0.6
    });
    [22, 31, 40].forEach((xPos) => {
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.6, 16, 20), siloMat);
      tank.position.set(xPos, 8, -40);
      tank.castShadow = true;
      tank.receiveShadow = true;
      this.scene.add(tank);
    });

    // 高所吊り上げテスト用：鉄骨架台（高さ6mのプラットフォーム）
    const steelMat = new THREE.MeshStandardMaterial({
      map: createMetalTexture('#3c444d'), roughness: 0.5, metalness: 0.7
    });
    const deckMat = new THREE.MeshStandardMaterial({
      map: createConcreteTextures(2, 2).map, roughness: 0.85
    });
    const platTop = new THREE.Mesh(new THREE.BoxGeometry(9, 0.5, 9), deckMat);
    platTop.position.set(22, 6.0, -8);
    platTop.castShadow = true;
    platTop.receiveShadow = true;
    this.scene.add(platTop);

    [[-4, -4], [4, -4], [-4, 4], [4, 4]].forEach(([px, pz]) => {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.45, 6.0, 0.45), steelMat);
      col.position.set(22 + px, 3.0, -8 + pz);
      col.castShadow = true;
      this.scene.add(col);
    });
    this.platform = { x: 22, z: -8, halfW: 4.5, halfD: 4.5, topY: 6.25 };
  }

  _buildCargos() {
    // 1. 赤コンテナ (8.5t)
    const redCont = createContainerTextures('#992b24');
    this._addCargo({
      name: '赤コンテナ',
      mass: 8.5,
      size: new THREE.Vector3(5.2, 2.4, 2.4),
      pos: new THREE.Vector3(0, 1.2, -16),
      material: new THREE.MeshStandardMaterial({
        map: redCont.map, bumpMap: redCont.bumpMap, bumpScale: 0.06, roughness: 0.6, metalness: 0.3
      })
    });

    // 2. 青コンテナ (6.0t)
    const blueCont = createContainerTextures('#1f4d78');
    this._addCargo({
      name: '青コンテナ',
      mass: 6.0,
      size: new THREE.Vector3(4.6, 2.2, 2.2),
      pos: new THREE.Vector3(-12, 1.1, -6),
      material: new THREE.MeshStandardMaterial({
        map: blueCont.map, bumpMap: blueCont.bumpMap, bumpScale: 0.06, roughness: 0.6, metalness: 0.3
      })
    });

    // 3. 積み上げ用コンクリートブロック × 3 (各3.5t)
    const conc = createConcreteTextures(1, 1);
    const blockMat = new THREE.MeshStandardMaterial({
      map: conc.map, bumpMap: conc.bumpMap, bumpScale: 0.04, roughness: 0.85
    });
    [
      new THREE.Vector3(10, 0.8, -14),
      new THREE.Vector3(14, 0.8, -14),
      new THREE.Vector3(12, 0.8, -10)
    ].forEach((p, idx) => {
      this._addCargo({
        name: `ブロック${idx + 1}`,
        mass: 3.5,
        size: new THREE.Vector3(2.2, 1.6, 2.2),
        pos: p,
        material: blockMat
      });
    });

    // 4. 鉄骨バンドル (4.2t)
    const steelMat = new THREE.MeshStandardMaterial({
      map: createMetalTexture('#636e7a'), roughness: 0.35, metalness: 0.8
    });
    this._addCargo({
      name: '鉄骨資材',
      mass: 4.2,
      size: new THREE.Vector3(6.4, 0.8, 1.2),
      pos: new THREE.Vector3(-6, 0.4, -24),
      material: steelMat
    });
  }

  _addCargo({ name, mass, size, pos, material }) {
    const group = new THREE.Group();
    group.position.copy(pos);

    const body = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), material);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    // 上面中央の吊りリング（玉掛ポイント）
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0xe0a419, roughness: 0.3, metalness: 0.7, emissive: 0x000000
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.055, 8, 16), ringMat);
    ring.position.set(0, size.y * 0.5 + 0.18, 0);
    group.add(ring);

    this.scene.add(group);

    this.cargos.push({
      name,
      mass,
      size,
      mesh: group,
      vel: new THREE.Vector3(),
      attached: false,
      setHighlight: (active) => {
        ringMat.emissive.setHex(active ? 0x16a34a : 0x000000);
        ringMat.color.setHex(active ? 0x4ade80 : 0xe0a419);
      }
    });
  }

  // 指定座標(x, z)の下にある支持面の高さ（地面・架台・他の荷物の上面）を返す
  getSupportHeight(x, z, ignoreCargo) {
    let maxH = 0;

    // 鉄骨架台の上か判定
    if (this.platform) {
      const p = this.platform;
      if (Math.abs(x - p.x) < p.halfW && Math.abs(z - p.z) < p.halfD) {
        maxH = Math.max(maxH, p.topY);
      }
    }

    // 他の荷物の上に積み上げられるように判定
    for (const c of this.cargos) {
      if (c === ignoreCargo || c.attached) continue;
      const dx = Math.abs(x - c.mesh.position.x);
      const dz = Math.abs(z - c.mesh.position.z);
      const rad = Math.max(c.size.x, c.size.z) * 0.45;
      if (dx < rad && dz < rad) {
        const top = c.mesh.position.y + c.size.y * 0.5;
        if (top > maxH) maxH = top;
      }
    }
    return maxH;
  }
}
