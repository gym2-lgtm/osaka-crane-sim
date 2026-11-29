export class CraneUI {
  constructor(physics, crane, world) {
    this.physics = physics;
    this.crane = crane;
    this.world = world;

    // 操作入力状態
    this.input = {
      steerLeft: false,
      steerRight: false,
      accel: false,
      brake: false,
      leftX: 0,
      leftY: 0,
      rightX: 0,
      rightY: 0
    };

    // 首振りカメラ状態
    this.camYaw = 0;
    this.camPitch = 0.08;
    this.lookPointerId = null;
    this.lastLookX = 0;
    this.lastLookY = 0;

    // DOM参照
    this.elModeDrive = document.getElementById('btn-mode-drive');
    this.elModeWork = document.getElementById('btn-mode-work');
    this.elCamReset = document.getElementById('btn-cam-reset');
    this.elUiDrive = document.getElementById('ui-drive');
    this.elUiWork = document.getElementById('ui-work');
    this.elRigging = document.getElementById('btn-rigging');
    this.elAlert = document.getElementById('alert-banner');
    this.elGear = document.getElementById('btn-gear');
    this.elHookBox = document.getElementById('hookcam-box');

    this.valStatus = document.getElementById('val-status');
    this.valAngle = document.getElementById('val-angle');
    this.valLength = document.getElementById('val-length');
    this.valLoad = document.getElementById('val-load');
    this.valSpeed = document.getElementById('val-speed');

    this.minimapCanvas = document.getElementById('minimap-canvas');
    this.minimapCtx = this.minimapCanvas.getContext('2d');
    this.alertTimer = null;

    this._bindModeButtons();
    this._bindDriveControls();
    this._bindJoystick('stick-left', 'knob-left', (x, y) => {
      this.input.leftX = x;
      this.input.leftY = y;
    });
    this._bindJoystick('stick-right', 'knob-right', (x, y) => {
      this.input.rightX = x;
      this.input.rightY = y;
    });
    this._bindCameraLook();
    this._bindKeyboardFallback();
  }

  _bindModeButtons() {
    this.elModeDrive.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      const res = this.physics.setMode('drive');
      if (!res.ok) {
        this.showTempAlert(res.message);
        return;
      }
      this.elModeDrive.classList.add('active');
      this.elModeWork.classList.remove('active');
      this.elUiDrive.classList.remove('hidden');
      this.elUiWork.classList.add('hidden');
      this.valStatus.textContent = '走行可能';
    });

    this.elModeWork.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      const res = this.physics.setMode('work');
      if (!res.ok) {
        this.showTempAlert(res.message);
        return;
      }
      this.elModeWork.classList.add('active');
      this.elModeDrive.classList.remove('active');
      this.elUiWork.classList.remove('hidden');
      this.elUiDrive.classList.add('hidden');
      this.valStatus.textContent = '作業中';
    });

    this.elCamReset.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.camYaw = 0;
      this.camPitch = 0.08;
    });

    this.elRigging.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.physics.toggleRigging();
    });

    this.elHookBox.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.elHookBox.classList.toggle('expanded');
    });
  }

  _bindDriveControls() {
    const bindHold = (id, key) => {
      const btn = document.getElementById(id);
      const down = (e) => {
        e.stopPropagation();
        btn.setPointerCapture(e.pointerId);
        this.input[key] = true;
        btn.classList.add('pressed');
      };
      const up = (e) => {
        e.stopPropagation();
        this.input[key] = false;
        btn.classList.remove('pressed');
      };
      btn.addEventListener('pointerdown', down);
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
    };

    bindHold('btn-steer-left', 'steerLeft');
    bindHold('btn-steer-right', 'steerRight');
    bindHold('btn-accel', 'accel');
    bindHold('btn-brake', 'brake');

    this.elGear.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      const g = this.physics.toggleGear();
      this.elGear.textContent = g;
      document.getElementById('btn-accel').textContent = g === 'D' ? '前進' : '後退';
    });
  }

  _bindJoystick(zoneId, knobId, onUpdate) {
    const zone = document.getElementById(zoneId);
    const knob = document.getElementById(knobId);
    const maxR = 36;
    let activeId = null;

    const updateFromEvent = (e) => {
      const rect = zone.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      let dx = e.clientX - cx;
      let dy = e.clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) {
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;

      // 正規化 (-1 ~ +1)、上がプラスになるようにY反転
      let nx = dx / maxR;
      let ny = -dy / maxR;
      if (Math.abs(nx) < 0.12) nx = 0;
      if (Math.abs(ny) < 0.12) ny = 0;
      onUpdate(nx, ny);
    };

    zone.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      activeId = e.pointerId;
      zone.setPointerCapture(e.pointerId);
      updateFromEvent(e);
    });

    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== activeId) return;
      e.stopPropagation();
      updateFromEvent(e);
    });

    const reset = (e) => {
      if (e.pointerId !== activeId) return;
      activeId = null;
      knob.style.transform = 'translate(0px, 0px)';
      onUpdate(0, 0);
    };
    zone.addEventListener('pointerup', reset);
    zone.addEventListener('pointercancel', reset);
  }

  _bindCameraLook() {
    const container = document.getElementById('canvas-container');
    container.addEventListener('pointerdown', (e) => {
      if (this.lookPointerId !== null) return;
      this.lookPointerId = e.pointerId;
      this.lastLookX = e.clientX;
      this.lastLookY = e.clientY;
    });

    window.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.lookPointerId) return;
      const dx = e.clientX - this.lastLookX;
      const dy = e.clientY - this.lastLookY;
      this.lastLookX = e.clientX;
      this.lastLookY = e.clientY;

      this.camYaw = Math.max(-1.6, Math.min(1.6, this.camYaw - dx * 0.0045));
      this.camPitch = Math.max(-0.55, Math.min(1.28, this.camPitch - dy * 0.0045));
    });

    const endLook = (e) => {
      if (e.pointerId === this.lookPointerId) {
        this.lookPointerId = null;
      }
    };
    window.addEventListener('pointerup', endLook);
    window.addEventListener('pointercancel', endLook);
  }

  // PCでの動作確認用キーボード補助
  _bindKeyboardFallback() {
    const keys = {};
    window.addEventListener('keydown', (e) => {
      keys[e.code] = true;
      if (e.code === 'Space') this.physics.toggleRigging();
      this._syncKeys(keys);
    });
    window.addEventListener('keyup', (e) => {
      keys[e.code] = false;
      this._syncKeys(keys);
    });
  }

  _syncKeys(k) {
    if (this.physics.mode === 'drive') {
      this.input.accel = !!k['KeyW'];
      this.input.brake = !!k['KeyS'];
      this.input.steerLeft = !!k['KeyA'];
      this.input.steerRight = !!k['KeyD'];
    } else {
      this.input.leftX = (k['KeyD'] ? 1 : 0) - (k['KeyA'] ? 1 : 0);
      this.input.leftY = (k['KeyW'] ? 1 : 0) - (k['KeyS'] ? 1 : 0);
      this.input.rightX = (k['ArrowRight'] ? 1 : 0) - (k['ArrowLeft'] ? 1 : 0);
      this.input.rightY = (k['ArrowUp'] ? 1 : 0) - (k['ArrowDown'] ? 1 : 0);
    }
  }

  showTempAlert(msg) {
    this.elAlert.textContent = msg;
    this.elAlert.classList.remove('hidden');
    clearTimeout(this.alertTimer);
    this.alertTimer = setTimeout(() => {
      if (!this.physics.isOverload) {
        this.elAlert.classList.add('hidden');
      }
    }, 2200);
  }

  updateHUD() {
    // キャビン視点の首振り適用
    this.crane.camera.rotation.order = 'YXZ';
    this.crane.camera.rotation.y = this.camYaw;
    this.crane.camera.rotation.x = this.camPitch;

    // 数値計器
    const deg = (this.crane.boomAngle * 180) / Math.PI;
    this.valAngle.textContent = `${deg.toFixed(1)}°`;
    this.valLength.textContent = `${this.crane.boomLength.toFixed(1)}m`;
    const mass = this.physics.attachedCargo ? this.physics.attachedCargo.mass : 0;
    this.valLoad.textContent = `${mass.toFixed(1)}t`;
    const kmh = Math.abs(this.physics.speed) * 3.6;
    this.valSpeed.textContent = `${Math.round(kmh)} km/h`;

    // 玉掛ボタン状態
    if (this.physics.attachedCargo) {
      this.elRigging.disabled = false;
      this.elRigging.textContent = '外す';
      this.elRigging.classList.remove('disabled');
      this.elRigging.classList.add('attached');
    } else if (this.physics.riggingCandidate) {
      this.elRigging.disabled = false;
      this.elRigging.textContent = '玉掛';
      this.elRigging.classList.remove('disabled', 'attached');
    } else {
      this.elRigging.disabled = true;
      this.elRigging.textContent = '玉掛';
      this.elRigging.classList.add('disabled');
      this.elRigging.classList.remove('attached');
    }

    // 過負荷警報表示
    if (this.physics.isOverload) {
      this.elAlert.textContent = '過負荷警報：ブームを縮めるか起こして下さい';
      this.elAlert.classList.remove('hidden');
    } else if (!this.alertTimer) {
      this.elAlert.classList.add('hidden');
    }

    this._drawMinimap();
  }

  _drawMinimap() {
    const ctx = this.minimapCtx;
    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;
    const scale = w / 120; // ±60mをマップに収める
    const toX = (wx) => w * 0.5 + wx * scale;
    const toY = (wz) => h * 0.5 + wz * scale;

    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, w, h);

    // グリッド
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    for (let i = -40; i <= 40; i += 20) {
      ctx.beginPath();
      ctx.moveTo(toX(i), 0);
      ctx.lineTo(toX(i), h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, toY(i));
      ctx.lineTo(w, toY(i));
      ctx.stroke();
    }

    // ターゲットゾーン
    ctx.strokeStyle = '#f0b429';
    for (const z of this.world.zones) {
      ctx.strokeRect(
        toX(z.x - z.w / 2),
        toY(z.z - z.d / 2),
        z.w * scale,
        z.d * scale
      );
    }

    // 荷物
    ctx.fillStyle = '#58a6ff';
    for (const c of this.world.cargos) {
      ctx.fillRect(toX(c.mesh.position.x) - 2, toY(c.mesh.position.z) - 2, 4, 4);
    }

    // 自車とブーム方向
    const cx = toX(this.crane.root.position.x);
    const cy = toY(this.crane.root.position.z);
    const tip = this.crane.getBoomTipWorldPosition();

    ctx.strokeStyle = '#d99b26';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(toX(tip.x), toY(tip.z));
    ctx.stroke();

    ctx.fillStyle = '#f0b429';
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.fill();
  }
}
