/**
 * js/scene3d.js
 * トロッコアドベンチャー：ワールドフラッグ197
 * Three.js 3Dトロッコ空間・コース別テーマ・分岐演出・画質制御
 */

const QUALITY_PRESETS = {
  high: {
    maxPixelRatio: 2,
    antialias: true,
    shadows: true,
    sceneryCount: 44,
    particleCount: 90,
    fogNear: 22,
    fogFar: 110
  },
  medium: {
    maxPixelRatio: 1.5,
    antialias: true,
    shadows: false,
    sceneryCount: 28,
    particleCount: 55,
    fogNear: 18,
    fogFar: 92
  },
  low: {
    maxPixelRatio: 1,
    antialias: false,
    shadows: false,
    sceneryCount: 14,
    particleCount: 24,
    fogNear: 15,
    fogFar: 74
  }
};

const COURSE_THEMES = {
  mix: {
    sky: 0x6ec6ff,
    fog: 0x9ad8ff,
    ground: 0x4caf50,
    propPrimary: 0x2e7d32,
    propAccent: 0x8d6e63,
    railGlow: 0xffca28,
    ambientIntensity: 0.72,
    sunColor: 0xfff8e1
  },
  asia: {
    sky: 0xffb74d,
    fog: 0xffcc80,
    ground: 0x7cb342,
    propPrimary: 0xd84315,
    propAccent: 0xffd54f,
    railGlow: 0xff7043,
    ambientIntensity: 0.75,
    sunColor: 0xffe0b2
  },
  europe: {
    sky: 0x7986cb,
    fog: 0xb0bec5,
    ground: 0x558b2f,
    propPrimary: 0x455a64,
    propAccent: 0xeceff1,
    railGlow: 0x4fc3f7,
    ambientIntensity: 0.7,
    sunColor: 0xffffff
  },
  africa: {
    sky: 0xff8a65,
    fog: 0xffab91,
    ground: 0xd4a359,
    propPrimary: 0x8d6e63,
    propAccent: 0x558b2f,
    railGlow: 0xffca28,
    ambientIntensity: 0.78,
    sunColor: 0xffe082
  },
  north_america: {
    sky: 0x4fc3f7,
    fog: 0x81d4fa,
    ground: 0x689f38,
    propPrimary: 0xbf360c,
    propAccent: 0x5d4037,
    railGlow: 0x29b6f6,
    ambientIntensity: 0.72,
    sunColor: 0xfffde7
  },
  south_america: {
    sky: 0x4dd0e1,
    fog: 0x80deea,
    ground: 0x2e7d32,
    propPrimary: 0x1b5e20,
    propAccent: 0xffb300,
    railGlow: 0x66bb6a,
    ambientIntensity: 0.74,
    sunColor: 0xfff9c4
  },
  oceania: {
    sky: 0x29b6f6,
    fog: 0x80d8ff,
    ground: 0xe6ce9a,
    propPrimary: 0x00897b,
    propAccent: 0x8d6e63,
    railGlow: 0x26c6da,
    ambientIntensity: 0.8,
    sunColor: 0xffffff
  },
  revenge: {
    sky: 0x311b92,
    fog: 0x512da8,
    ground: 0x37474f,
    propPrimary: 0x7e57c2,
    propAccent: 0xff5252,
    railGlow: 0xff4081,
    ambientIntensity: 0.65,
    sunColor: 0xd1c4e9
  }
};

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - clamp(t, 0, 1), 3);
}

export class TroccoScene3D {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {Object} options
   * @param {string} options.quality "high" | "medium" | "low"
   * @param {Object} options.THREE Three.jsモジュール（省略時は window.THREE）
   */
  constructor(canvas, { quality = "medium", THREE = null } = {}) {
    this.canvas = canvas;
    this.THREE = THREE || (typeof window !== "undefined" ? window.THREE : null);
    this.quality = QUALITY_PRESETS[quality] ? quality : "medium";
    this.themeKey = "mix";

    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.sunLight = null;
    this.ambientLight = null;

    this.cartGroup = null;
    this.cartWheels = [];
    this.trackGroup = null;
    this.ties = [];
    this.sceneryGroup = null;
    this.sceneryItems = [];
    this.gateGroup = null;
    this.leftBoardMesh = null;
    this.rightBoardMesh = null;
    this.leftFrameMat = null;
    this.rightFrameMat = null;
    this.leftBoardTexture = null;
    this.rightBoardTexture = null;
    this.groundMesh = null;

    // 紙吹雪パーティクル
    this.particleGroup = null;
    this.particles = [];

    // 演出ステート
    this.mode = "idle"; // "idle" | "question" | "resolve_correct" | "resolve_wrong"
    this.selectedSide = "left"; // "left" | "right"
    this.tiltInput = 0; // -1.0 .. +1.0
    this.progress = 0; // 0.0 .. 1.0 (分岐ゲートまでの接近度)
    this.baseSpeed = 24;
    this.speedMultiplier = 1;
    this.trackScroll = 0;

    // 判定演出アニメーション用
    this.resolveTimer = 0;
    this.resolveDuration = 1.15;
    this.resolveSide = "left";
    this.resolveCallback = null;
    this.shakeIntensity = 0;

    // ループ管理
    this.rafId = null;
    this.lastTime = 0;
    this.disposed = false;

    this._handleResize = this._handleResize.bind(this);
    this._animate = this._animate.bind(this);

    if (this.THREE && this.canvas) {
      this._initScene();
      this.start();
    } else {
      console.warn("Three.js または Canvas が見つからないため 3D 描画をスキップします。");
    }
  }

  _initScene() {
    const THREE = this.THREE;
    const preset = QUALITY_PRESETS[this.quality];
    const theme = COURSE_THEMES[this.themeKey];

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(theme.sky);
    this.scene.fog = new THREE.Fog(theme.fog, preset.fogNear, preset.fogFar);

    const width = this.canvas.clientWidth || window.innerWidth || 800;
    const height = this.canvas.clientHeight || window.innerHeight || 600;
    this.camera = new THREE.PerspectiveCamera(62, width / height, 0.2, 160);
    this.camera.position.set(0, 3.6, 7.6);
    this.camera.lookAt(0, 1.5, -14);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: preset.antialias,
      powerPreference: "high-performance"
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.maxPixelRatio));
    this.renderer.setSize(width, height, false);
    this.renderer.shadowMap.enabled = preset.shadows;
    if (preset.shadows) {
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

    // ライティング
    this.ambientLight = new THREE.AmbientLight(0xffffff, theme.ambientIntensity);
    this.scene.add(this.ambientLight);

    this.sunLight = new THREE.DirectionalLight(theme.sunColor, 0.95);
    this.sunLight.position.set(16, 28, 12);
    if (preset.shadows) {
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(1024, 1024);
    }
    this.scene.add(this.sunLight);

    this._buildGround();
    this._buildTrack();
    this._buildCart();
    this._buildBranchGates();
    this._rebuildScenery();
    this._buildConfettiPool();

    window.addEventListener("resize", this._handleResize);
  }

  _buildGround() {
    const THREE = this.THREE;
    const theme = COURSE_THEMES[this.themeKey];

    const groundGeo = new THREE.PlaneGeometry(240, 260);
    const groundMat = new THREE.MeshLambertMaterial({ color: theme.ground });
    this.groundMesh = new THREE.Mesh(groundGeo, groundMat);
    this.groundMesh.rotation.x = -Math.PI / 2;
    this.groundMesh.position.set(0, -0.05, -70);
    this.groundMesh.receiveShadow = true;
    this.scene.add(this.groundMesh);
  }

  _buildTrack() {
    const THREE = this.THREE;
    this.trackGroup = new THREE.Group();
    this.scene.add(this.trackGroup);

    // 砂利路盤（メイン）
    const bedGeo = new THREE.BoxGeometry(4.2, 0.16, 150);
    const bedMat = new THREE.MeshLambertMaterial({ color: 0x6d5d53 });
    const bed = new THREE.Mesh(bedGeo, bedMat);
    bed.position.set(0, 0.02, -55);
    this.trackGroup.add(bed);

    // 金属レール2本（メイン）
    const railMat = new THREE.MeshStandardMaterial({
      color: 0xcfd8dc,
      metalness: 0.65,
      roughness: 0.3
    });
    const railGeo = new THREE.BoxGeometry(0.14, 0.14, 150);
    for (const x of [-1.05, 1.05]) {
      const rail = new THREE.Mesh(railGeo, railMat);
      rail.position.set(x, 0.18, -55);
      this.trackGroup.add(rail);
    }

    // 枕木プール（Z方向へ無限スクロール）
    const tieGeo = new THREE.BoxGeometry(3.1, 0.12, 0.36);
    const tieMat = new THREE.MeshLambertMaterial({ color: 0x4e342e });
    this.ties = [];
    for (let i = 0; i < 42; i++) {
      const tie = new THREE.Mesh(tieGeo, tieMat);
      tie.position.set(0, 0.1, 14 - i * 3.0);
      this.trackGroup.add(tie);
      this.ties.push(tie);
    }
  }

  _buildCart() {
    const THREE = this.THREE;
    this.cartGroup = new THREE.Group();
    this.cartGroup.position.set(0, 0.25, 1.5);
    this.scene.add(this.cartGroup);

    // トロッコ本体（木製＋金属フレーム風）
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0xd84315,
      roughness: 0.5,
      metalness: 0.15
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0xffca28,
      roughness: 0.35,
      metalness: 0.5
    });
    const darkMat = new THREE.MeshLambertMaterial({ color: 0x37474f });

    const base = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.9, 2.7), bodyMat);
    base.position.set(0, 0.72, 0);
    base.castShadow = true;
    this.cartGroup.add(base);

    // 上部リム
    const rim = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.16, 2.84), trimMat);
    rim.position.set(0, 1.2, 0);
    this.cartGroup.add(rim);

    // 内部くぼみ
    const inner = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.15, 2.4), darkMat);
    inner.position.set(0, 1.22, 0);
    this.cartGroup.add(inner);

    // ヘッドライト2灯
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff59d });
    for (const x of [-0.62, 0.62]) {
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 12), lampMat);
      lamp.rotation.x = Math.PI / 2;
      lamp.position.set(x, 0.85, -1.38);
      this.cartGroup.add(lamp);
    }

    // 車輪4つ
    const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.18, 14);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x263238, metalness: 0.6, roughness: 0.4 });
    this.cartWheels = [];
    const wheelCoords = [
      [-1.02, 0.32, -0.82],
      [1.02, 0.32, -0.82],
      [-1.02, 0.32, 0.82],
      [1.02, 0.32, 0.82]
    ];
    for (const [wx, wy, wz] of wheelCoords) {
      const wheel = new THREE.Mesh(wheelGeo, wheelMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(wx, wy, wz);
      this.cartGroup.add(wheel);
      this.cartWheels.push(wheel);
    }
  }

  _buildBranchGates() {
    const THREE = this.THREE;
    this.gateGroup = new THREE.Group();
    this.gateGroup.position.set(0, 0, -68);
    this.gateGroup.visible = false;
    this.scene.add(this.gateGroup);

    const pillarMat = new THREE.MeshLambertMaterial({ color: 0x5d4037 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0xb0bec5, metalness: 0.6, roughness: 0.3 });

    // 分岐先の左右Y字レール装飾
    for (const dir of [-1, 1]) {
      const branchRail = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.14, 24), railMat);
      branchRail.position.set(dir * 3.4, 0.12, -2);
      branchRail.rotation.y = dir * -0.18;
      this.gateGroup.add(branchRail);
    }

    // 左・右それぞれのゲート枠と大型ボード
    const createGateSide = (side) => {
      const dir = side === "left" ? -1 : 1;
      const offsetX = dir * 4.35;
      const sideGroup = new THREE.Group();
      sideGroup.position.set(offsetX, 0, 0);

      // 左右の柱
      const pillarGeo = new THREE.BoxGeometry(0.45, 6.2, 0.45);
      const pL = new THREE.Mesh(pillarGeo, pillarMat);
      pL.position.set(-2.6, 3.1, 0);
      const pR = new THREE.Mesh(pillarGeo, pillarMat);
      pR.position.set(2.6, 3.1, 0);
      sideGroup.add(pL, pR);

      // 上部フレーム（選択中ハイライト用）
      const frameMat = new THREE.MeshStandardMaterial({
        color: side === "left" ? 0x29b6f6 : 0xff7043,
        emissive: 0x000000,
        roughness: 0.4
      });
      const frame = new THREE.Mesh(new THREE.BoxGeometry(5.6, 3.7, 0.25), frameMat);
      frame.position.set(0, 4.35, -0.16);
      sideGroup.add(frame);

      // 看板表示面（国旗 or 国名テクスチャ）
      const boardGeo = new THREE.PlaneGeometry(5.1, 3.2);
      const boardMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const board = new THREE.Mesh(boardGeo, boardMat);
      board.position.set(0, 4.35, 0.02);
      sideGroup.add(board);

      this.gateGroup.add(sideGroup);
      if (side === "left") {
        this.leftBoardMesh = board;
        this.leftFrameMat = frameMat;
      } else {
        this.rightBoardMesh = board;
        this.rightFrameMat = frameMat;
      }
    };

    createGateSide("left");
    createGateSide("right");
  }

  _rebuildScenery() {
    const THREE = this.THREE;
    if (this.sceneryGroup) {
      this.scene.remove(this.sceneryGroup);
      this.sceneryItems = [];
    }

    const preset = QUALITY_PRESETS[this.quality];
    const theme = COURSE_THEMES[this.themeKey] || COURSE_THEMES.mix;

    this.sceneryGroup = new THREE.Group();
    this.scene.add(this.sceneryGroup);

    const trunkMat = new THREE.MeshLambertMaterial({ color: theme.propAccent });
    const leafMat = new THREE.MeshLambertMaterial({ color: theme.propPrimary });
    const rockMat = new THREE.MeshLambertMaterial({ color: 0x78909c });

    for (let i = 0; i < preset.sceneryCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const distX = 7.5 + Math.random() * 24;
      const posZ = 14 - Math.random() * 125;

      const prop = new THREE.Group();
      const kind = i % 3;

      if (kind === 0) {
        // 針葉樹・木オブジェクト
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 2.2, 6), trunkMat);
        trunk.position.y = 1.1;
        const crown = new THREE.Mesh(new THREE.ConeGeometry(1.75, 4.2, 7), leafMat);
        crown.position.y = 3.8;
        prop.add(trunk, crown);
      } else if (kind === 1) {
        // 岩・ピラミッド・ランドマーク風
        const scale = 1.2 + Math.random() * 2.2;
        const mound = new THREE.Mesh(new THREE.ConeGeometry(scale * 1.4, scale * 2.0, 4), rockMat);
        mound.position.y = scale;
        mound.rotation.y = Math.random() * Math.PI;
        prop.add(mound);
      } else {
        // 低木・トーテム風柱
        const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(1.25 + Math.random() * 0.8, 0), leafMat);
        bush.position.y = 1.1;
        prop.add(bush);
      }

      prop.position.set(side * distX, 0, posZ);
      this.sceneryGroup.add(prop);
      this.sceneryItems.push(prop);
    }
  }

  _buildConfettiPool() {
    const THREE = this.THREE;
    if (this.particleGroup) {
      this.scene.remove(this.particleGroup);
    }

    const preset = QUALITY_PRESETS[this.quality];
    this.particleGroup = new THREE.Group();
    this.particleGroup.visible = false;
    this.scene.add(this.particleGroup);
    this.particles = [];

    const palette = [0xffeb3b, 0xff5252, 0x40c4ff, 0x69f0ae, 0xffab40, 0xe040fb];
    const geo = new THREE.PlaneGeometry(0.32, 0.22);

    for (let i = 0; i < preset.particleCount; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: palette[i % palette.length],
        side: THREE.DoubleSide
      });
      const mesh = new THREE.Mesh(geo, mat);
      this.particleGroup.add(mesh);
      this.particles.push({
        mesh,
        vx: 0,
        vy: 0,
        vz: 0,
        vrx: 0,
        vry: 0
      });
    }
  }

  _spawnConfetti(originX = 0) {
    if (!this.particleGroup) return;
    this.particleGroup.visible = true;
    for (const p of this.particles) {
      p.mesh.position.set(
        originX + (Math.random() - 0.5) * 4.5,
        2.5 + Math.random() * 2.5,
        -2.5 + (Math.random() - 0.5) * 3.0
      );
      p.vx = (Math.random() - 0.5) * 9;
      p.vy = 4 + Math.random() * 8;
      p.vz = -2 + (Math.random() - 0.5) * 7;
      p.vrx = (Math.random() - 0.5) * 12;
      p.vry = (Math.random() - 0.5) * 12;
    }
  }

  // =========================================================================
  // 公開API：テーマ・画質・問題表示・演出制御
  // =========================================================================

  setTheme(courseKey = "mix") {
    const key = COURSE_THEMES[courseKey] ? courseKey : "mix";
    this.themeKey = key;
    if (!this.scene) return;

    const theme = COURSE_THEMES[key];
    const preset = QUALITY_PRESETS[this.quality];
    this.scene.background.setHex(theme.sky);
    this.scene.fog = new this.THREE.Fog(theme.fog, preset.fogNear, preset.fogFar);
    if (this.groundMesh) this.groundMesh.material.color.setHex(theme.ground);
    if (this.ambientLight) this.ambientLight.intensity = theme.ambientIntensity;
    if (this.sunLight) this.sunLight.color.setHex(theme.sunColor);

    this._rebuildScenery();
  }

  setQuality(quality = "medium") {
    if (!QUALITY_PRESETS[quality] || quality === this.quality) return;
    this.quality = quality;
    if (!this.renderer || !this.scene) return;

    const preset = QUALITY_PRESETS[quality];
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.maxPixelRatio));
    this.renderer.shadowMap.enabled = preset.shadows;

    const theme = COURSE_THEMES[this.themeKey] || COURSE_THEMES.mix;
    this.scene.fog = new this.THREE.Fog(theme.fog, preset.fogNear, preset.fogFar);
    this._rebuildScenery();
    this._buildConfettiPool();
  }

  setIdleMode() {
    this.mode = "idle";
    this.speedMultiplier = 0.65;
    this.progress = 0;
    this.shakeIntensity = 0;
    if (this.gateGroup) this.gateGroup.visible = false;
    if (this.particleGroup) this.particleGroup.visible = false;
    this._resetCartTransform();
  }

  /**
   * 問題の左右選択肢ボードをセットし、走行モードへ移行
   * @param {Object} leftOption  { type: "flag"|"text", flagUrl?, label?, code? }
   * @param {Object} rightOption { type: "flag"|"text", flagUrl?, label?, code? }
   * @param {Object} options     { speedMultiplier?: number }
   */
  setupQuestion(leftOption, rightOption, { speedMultiplier = 1 } = {}) {
    this.mode = "question";
    this.progress = 0;
    this.speedMultiplier = speedMultiplier;
    this.shakeIntensity = 0;
    this._resetCartTransform();

    if (this.particleGroup) this.particleGroup.visible = false;
    if (this.gateGroup) {
      this.gateGroup.visible = true;
      this.gateGroup.position.z = -74;
    }

    this._applyBoardOption("left", leftOption);
    this._applyBoardOption("right", rightOption);
    this.setSelectedSide(this.selectedSide);
  }

  setSelectedSide(side) {
    this.selectedSide = side === "right" ? "right" : "left";
    if (this.leftFrameMat && this.rightFrameMat) {
      this.leftFrameMat.emissive.setHex(this.selectedSide === "left" ? 0x0288d1 : 0x000000);
      this.rightFrameMat.emissive.setHex(this.selectedSide === "right" ? 0xd84315 : 0x000000);
    }
  }

  setTiltInput(normalizedTilt) {
    this.tiltInput = clamp(Number(normalizedTilt) || 0, -1, 1);
  }

  /**
   * 残り時間割合に応じて分岐ゲートを迫らせる (0.0: 開始 → 1.0: 到達直前)
   */
  setQuestionProgress(ratio) {
    this.progress = clamp(Number(ratio) || 0, 0, 1);
  }

  /**
   * 正解突破 or 不正解断崖落下アニメーションを実行
   * @param {Object} params
   * @param {boolean} params.isCorrect
   * @param {"left"|"right"} params.chosenSide
   * @returns {Promise<void>}
   */
  playResolution({ isCorrect, chosenSide }) {
    return new Promise((resolve) => {
      if (!this.scene) {
        setTimeout(resolve, 450);
        return;
      }
      this.resolveSide = chosenSide === "right" ? "right" : "left";
      this.resolveTimer = 0;
      this.resolveDuration = isCorrect ? 0.95 : 1.15;
      this.resolveCallback = resolve;

      if (isCorrect) {
        this.mode = "resolve_correct";
        this._spawnConfetti(this.resolveSide === "left" ? -3.2 : 3.2);
      } else {
        this.mode = "resolve_wrong";
        this.shakeIntensity = 0.55;
      }
    });
  }

  _resetCartTransform() {
    if (!this.cartGroup) return;
    this.cartGroup.position.set(0, 0.25, 1.5);
    this.cartGroup.rotation.set(0, 0, 0);
  }

  // =========================================================================
  // 看板テクスチャ描画（国旗画像 / テキスト看板）
  // =========================================================================

  _applyBoardOption(side, option) {
    const mesh = side === "left" ? this.leftBoardMesh : this.rightBoardMesh;
    if (!mesh || !this.THREE) return;

    // 初期キャンバス（読み込み中のプレースホルダー or テキスト描画）
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 320;
    this._drawBoardCanvas(canvas, option, null, side);
    this._setBoardTexture(side, canvas);

    if (option?.type === "flag" && option.flagUrl) {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        if (this.disposed) return;
        this._drawBoardCanvas(canvas, option, img, side);
        const tex = side === "left" ? this.leftBoardTexture : this.rightBoardTexture;
        if (tex) tex.needsUpdate = true;
      };
      img.src = option.flagUrl;
    }
  }

  _setBoardTexture(side, canvas) {
    const THREE = this.THREE;
    const mesh = side === "left" ? this.leftBoardMesh : this.rightBoardMesh;
    if (!mesh) return;

    const prevTex = side === "left" ? this.leftBoardTexture : this.rightBoardTexture;
    if (prevTex) prevTex.dispose();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace || undefined;
    mesh.material.map = tex;
    mesh.material.needsUpdate = true;

    if (side === "left") {
      this.leftBoardTexture = tex;
    } else {
      this.rightBoardTexture = tex;
    }
  }

  _drawBoardCanvas(canvas, option, img, side) {
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;

    // 背景
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(0, 0, w, h);

    // 上部アクセント帯
    ctx.fillStyle = side === "left" ? "#0288d1" : "#f4511e";
    ctx.fillRect(0, 0, w, 44);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 24px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(side === "left" ? "◀ ひだりルート" : "みぎルート ▶", w / 2, 23);

    if (option?.type === "flag") {
      if (img) {
        // アスペクト比維持で中央フィット
        const areaX = 36;
        const areaY = 62;
        const areaW = w - 72;
        const areaH = h - 84;
        const scale = Math.min(areaW / img.width, areaH / img.height);
        const drawW = img.width * scale;
        const drawH = img.height * scale;
        const drawX = areaX + (areaW - drawW) / 2;
        const drawY = areaY + (areaH - drawH) / 2;

        ctx.save();
        ctx.shadowColor = "rgba(0,0,0,0.22)";
        ctx.shadowBlur = 12;
        ctx.drawImage(img, drawX, drawY, drawW, drawH);
        ctx.restore();

        ctx.strokeStyle = "rgba(0,0,0,0.18)";
        ctx.lineWidth = 3;
        ctx.strokeRect(drawX, drawY, drawW, drawH);
      } else {
        ctx.fillStyle = "#64748b";
        ctx.font = "bold 34px sans-serif";
        ctx.fillText((option.code || "FLAG").toUpperCase(), w / 2, h / 2 + 16);
      }
    } else {
      // テキストモード（国名逆引き・特徴ヒントなど）
      const text = String(option?.label || "");
      ctx.fillStyle = "#0f172a";
      const fontSize = text.length > 10 ? 36 : text.length > 7 ? 44 : 54;
      ctx.font = `900 ${fontSize}px "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif`;

      // 長い国名は2行折り返し
      if (text.length > 9) {
        const mid = Math.ceil(text.length / 2);
        ctx.fillText(text.slice(0, mid), w / 2, h / 2 - 8);
        ctx.fillText(text.slice(mid), w / 2, h / 2 + fontSize + 2);
      } else {
        ctx.fillText(text, w / 2, h / 2 + 18);
      }
    }
  }

  // =========================================================================
  // アニメーションループ
  // =========================================================================

  start() {
    if (this.rafId || !this.renderer) return;
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this._animate);
  }

  stop() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  _animate(now) {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this._animate);

    const dt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;

    this._updateWorld(dt, now * 0.001);
    this.renderer.render(this.scene, this.camera);
  }

  _updateWorld(dt, elapsedSec) {
    const speed = this.baseSpeed * this.speedMultiplier;

    // 1. 枕木と沿線オブジェクトのスクロール
    const scrollDelta = (this.mode === "resolve_wrong" ? speed * 0.25 : speed) * dt;
    this.trackScroll += scrollDelta;

    for (const tie of this.ties) {
      tie.position.z += scrollDelta;
      if (tie.position.z > 16) {
        tie.position.z -= 42 * 3.0;
      }
    }

    for (const prop of this.sceneryItems) {
      prop.position.z += scrollDelta;
      if (prop.position.z > 18) {
        prop.position.z -= 125;
      }
    }

    // 車輪の回転
    for (const wheel of this.cartWheels) {
      wheel.rotation.x -= scrollDelta * 1.1;
    }

    // 2. モード別トロッコ・ゲート・カメラ制御
    if (this.mode === "idle") {
      const sway = Math.sin(elapsedSec * 1.4) * 0.3;
      this.cartGroup.position.x = lerp(this.cartGroup.position.x, sway, dt * 3);
      this.cartGroup.position.y = 0.25 + Math.sin(elapsedSec * 14) * 0.025;
      this.cartGroup.rotation.z = -sway * 0.14;

      this.camera.position.x = lerp(this.camera.position.x, sway * 0.6, dt * 2.5);
      this.camera.position.y = lerp(this.camera.position.y, 3.6, dt * 2.5);
      this.camera.position.z = lerp(this.camera.position.z, 7.6, dt * 2.5);
      this.camera.rotation.z = lerp(this.camera.rotation.z, 0, dt * 3);
      this.camera.lookAt(0, 1.5, -14);
    } else if (this.mode === "question") {
      const targetX = this.selectedSide === "left" ? -1.45 : 1.45;
      this.cartGroup.position.x = lerp(this.cartGroup.position.x, targetX, dt * 7.5);
      this.cartGroup.position.y = 0.25 + Math.sin(elapsedSec * 24) * 0.032;

      const targetRoll = (this.selectedSide === "left" ? 0.13 : -0.13) - this.tiltInput * 0.08;
      this.cartGroup.rotation.z = lerp(this.cartGroup.rotation.z, targetRoll, dt * 8);
      this.cartGroup.rotation.y = lerp(
        this.cartGroup.rotation.y,
        this.selectedSide === "left" ? 0.08 : -0.08,
        dt * 7
      );

      // 分岐ゲートが時間経過とともに手前へ迫る
      if (this.gateGroup) {
        const targetGateZ = lerp(-72, -13.5, this.progress);
        this.gateGroup.position.z = lerp(this.gateGroup.position.z, targetGateZ, dt * 8);
      }

      this.camera.position.x = lerp(this.camera.position.x, this.cartGroup.position.x * 0.68, dt * 5);
      this.camera.position.y = lerp(this.camera.position.y, 3.85, dt * 4);
      this.camera.position.z = lerp(this.camera.position.z, 7.8, dt * 4);
      this.camera.lookAt(this.cartGroup.position.x * 0.5, 2.0, -18);
      this.camera.rotation.z = lerp(this.camera.rotation.z, -this.tiltInput * 0.06, dt * 6);
    } else if (this.mode === "resolve_correct") {
      this.resolveTimer += dt;
      const t = clamp(this.resolveTimer / this.resolveDuration, 0, 1);
      const dir = this.resolveSide === "left" ? -1 : 1;

      const targetX = dir * 3.8;
      this.cartGroup.position.x = lerp(this.cartGroup.position.x, targetX, dt * 9);
      this.cartGroup.position.y = 0.25 + Math.sin(t * Math.PI) * 0.45; // 喜びの小ジャンプ
      this.cartGroup.rotation.z = lerp(this.cartGroup.rotation.z, -dir * 0.12, dt * 8);

      if (this.gateGroup) {
        this.gateGroup.position.z += 52 * dt;
      }

      this.camera.position.x = lerp(this.camera.position.x, targetX * 0.72, dt * 6);
      this.camera.position.z = lerp(this.camera.position.z, 6.4, dt * 5);
      this.camera.lookAt(targetX * 0.8, 2.1, -20);

      this._updateConfetti(dt);

      if (t >= 1 && this.resolveCallback) {
        const cb = this.resolveCallback;
        this.resolveCallback = null;
        cb();
      }
    } else if (this.mode === "resolve_wrong") {
      this.resolveTimer += dt;
      const t = clamp(this.resolveTimer / this.resolveDuration, 0, 1);
      const dir = this.resolveSide === "left" ? -1 : 1;

      // 断崖へ飛び出して回転しながら落下
      this.cartGroup.position.x = lerp(this.cartGroup.position.x, dir * 4.4, dt * 7);
      this.cartGroup.position.z -= 12 * dt;
      this.cartGroup.position.y = 0.25 - Math.pow(t, 2) * 18;
      this.cartGroup.rotation.x -= 4.2 * dt;
      this.cartGroup.rotation.z += dir * 3.5 * dt;

      if (this.gateGroup) {
        this.gateGroup.position.z += 14 * dt;
      }

      // カメラシェイク
      const shake = this.shakeIntensity * (1 - easeOutCubic(t));
      const sx = (Math.random() - 0.5) * shake;
      const sy = (Math.random() - 0.5) * shake;
      this.camera.position.x = dir * 2.2 + sx;
      this.camera.position.y = 4.2 + sy;
      this.camera.lookAt(this.cartGroup.position.x, Math.max(-6, this.cartGroup.position.y), this.cartGroup.position.z - 6);

      if (t >= 1 && this.resolveCallback) {
        const cb = this.resolveCallback;
        this.resolveCallback = null;
        cb();
      }
    }
  }

  _updateConfetti(dt) {
    if (!this.particleGroup || !this.particleGroup.visible) return;
    for (const p of this.particles) {
      p.vy -= 14 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += p.vrx * dt;
      p.mesh.rotation.y += p.vry * dt;
    }
  }

  _handleResize() {
    if (!this.renderer || !this.camera || !this.canvas) return;
    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;
    if (!width || !height) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  dispose() {
    this.disposed = true;
    this.stop();
    window.removeEventListener("resize", this._handleResize);
    if (this.leftBoardTexture) this.leftBoardTexture.dispose();
    if (this.rightBoardTexture) this.rightBoardTexture.dispose();
    if (this.renderer) {
      this.renderer.dispose();
    }
  }
}
