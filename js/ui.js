import * as THREE from 'three';

export class CraneUI {
  constructor(physics, crane, world, audio) {
    this.physics = physics;
    this.crane = crane;
    this.world = world;
    this.audio = audio;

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

    this.camYaw = 0;
    this.camPitch = 0.04;
    this.autoTrack = true;
    this.manualLookCooldown = 0;
    this.lookPointerId = null;
    this.lastLookX = 0;
    this.lastLookY = 0;

    this.elModeDrive = document.getElementById('btn-mode-drive');
    this.elModeWork = document.getElementById('btn-mode-work');
    this.elAutoTrack = document.getElementById('btn-auto-track');
    this.elCamReset = document.getElementById('btn-cam-reset');
    this.elMute = document.getElementById('btn-mute');
    this.elAreaSelect = document.getElementById('select-area');
    this.elUiDrive = document.getElementById('ui-drive');
    this.elUiWork = document.getElementById('ui-work');
    this.elRigging = document.getElementById('btn-rigging');
    this.elAlert = document.getElementById('alert-banner');
    this.elGear = document.getElementById('btn-gear');
    this.elAccel = document.getElementById('btn-accel');
    this.elHookBox = document.getElementById('hookcam-box');
    this.elHookHeight = document.getElementById('hookcam-height');

    this.elMissionBox = document.getElementById('mission-box');
    this.elMissionTitle = document.getElementById('mission-title');
    this.elMissionParking = document.getElementById('mission-parking');
    this.elMissionTimer = document.getElementById('mission-timer');
    this.elMissionProgress = document.getElementById('mission-progress');
    this.elMissionReset = document.getElementById('btn-mission-reset');

    this.valAngle = document.getElementById('val-angle');
    this.valLength = document.getElementById('val-length');
    this.valLoad = document.getElementById('val-load');
    this.valWind = document.getElementById('val-wind');
    this.valSpeed = document.getElementById('val-speed');

    this.minimapCanvas = document.getElementById('minimap-canvas');
    this.minimapCtx = this.minimapCanvas.getContext('2d');
    this.alertTimer = null;
    this.lastSyncedArea = 'midosuji';

    this._tmpLocalTarget = new THREE.Vector3();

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

  _syncGearUI() {
    this.elGear.textContent = this.physics.gear;
    this.elAccel.textContent = this.physics.gear === 'D' ? '前進' : '後退';
  }

  _setModeUI(mode) {
    if (mode === 'drive') {
      this.elModeDrive.classList.add('active');
      this.elModeWork.classList.remove('active');
      this.elUiDrive.classList.remove('hidden');
      this.elUiWork.classList.add('hidden');
      this.elHookBox.classList.add('hidden');
      this.lookPointerId = null;
      this.camYaw = 0;
      this.camPitch = 0.04;
      this._syncGearUI();
    } else {
      this.elModeWork.classList.add('active');
      this.elModeDrive.classList.remove('active');
      this.elUiWork.classList.remove('hidden');
      this.elUiDrive.classList.add('hidden');
      this.elHookBox.classList.remove('hidden');
      this.input.steerLeft = false;
      this.input.steerRight = false;
      this.input.accel = false;
      this.input.brake = false;
    }
  }

  _bindModeButtons() {
    this.elModeDrive.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      const res = this.physics.setMode('drive');
      if (!res.ok) {
        this.showTempAlert(res.message, false);
        return;
      }
      this._setModeUI('drive');
    });

    this.elModeWork.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      const res = this.physics.setMode('work');
      if (!res.ok) {
        this.showTempAlert(res.message, false);
        return;
      }
      this._setModeUI('work');
    });

    this.elAutoTrack.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.autoTrack = !this.autoTrack;
      this.elAutoTrack.classList.toggle('active-sub', this.autoTrack);
      this.showTempAlert(this.autoTrack ? 'フック自動追尾：ON' : 'フック自動追尾：OFF', true);
    });

    this.elCamReset.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.camYaw = 0;
      this.camPitch = 0.04;
      this.manualLookCooldown = 1.5;
    });

    this.elMute.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      const muted = this.audio.toggleMute();
      this.elMute.textContent = muted ? '音:切' : '音:入';
    });

    this.elAreaSelect.addEventListener('change', (e) => {
      const targetArea = e.target.value;
      this.physics.teleportToArea(targetArea);
      this._setModeUI('drive');
      this.lastSyncedArea = targetArea;
      this.showTempAlert(`${this.world.getAreaName(targetArea)}へ移動しました`, true);
    });

    this.elMissionReset.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.physics.resetCurrentAreaCargos();
      this.showTempAlert('現場の資材を初期位置へ戻しました', true);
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
      btn.addEventListener('lostpointercapture', up);
    };

    bindHold('btn-steer-left', 'steerLeft');
    bindHold('btn-steer-right', 'steerRight');
    bindHold('btn-accel', 'accel');
    bindHold('btn-brake', 'brake');

    this.elGear.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.physics.toggleGear();
      this._syncGearUI();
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
    zone.addEventListener('lostpointercapture', reset);
  }

  _bindCameraLook() {
    const container = document.getElementById('canvas-container');
    container.addEventListener('pointerdown', (e) => {
      if (this.physics.mode === 'drive') return;
      if (this.lookPointerId !== null) return;
      this.lookPointerId = e.pointerId;
      this.lastLookX = e.clientX;
      this.lastLookY = e.clientY;
      this.manualLookCooldown = 2.5;
    });

    window.addEventListener('pointermove', (e) => {
      if (this.physics.mode === 'drive') return;
      if (e.pointerId !== this.lookPointerId) return;
      const dx = e.clientX - this.lastLookX;
      const dy = e.clientY - this.lastLookY;
      this.lastLookX = e.clientX;
      this.lastLookY = e.clientY;
      this.manualLookCooldown = 2.5;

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

  showTempAlert(msg, isInfo = false) {
    this.elAlert.textContent = msg;
    this.elAlert.classList.toggle('info', isInfo);
    this.elAlert.classList.remove('hidden');
    clearTimeout(this.alertTimer);
    this.alertTimer = setTimeout(() => {
      this.alertTimer = null;
      if (!this.physics.isOverload) {
        this.elAlert.classList.add('hidden');
      }
    }, 2600);
  }

  updateHUD(dt = 0.016) {
    if (this.physics.mode === 'drive') {
      this.camYaw = 0;
      this.camPitch = 0.04;
    } else {
      if (this.manualLookCooldown > 0) {
        this.manualLookCooldown = Math.max(0, this.manualLookCooldown - dt);
      }

      if (this.autoTrack && this.lookPointerId === null && this.manualLookCooldown <= 0) {
        this.crane.cameraPivot.updateMatrixWorld(true);
        this._tmpLocalTarget.copy(this.physics.hookPos);
        if (this.physics.attachedCargo) {
          this._tmpLocalTarget.y -= 0.8;
        }
        this.crane.cameraPivot.worldToLocal(this._tmpLocalTarget);
        const horizDist = Math.max(0.5, Math.hypot(this._tmpLocalTarget.x, this._tmpLocalTarget.z));
        const targetYaw = THREE.MathUtils.clamp(Math.atan2(-this._tmpLocalTarget.x, -this._tmpLocalTarget.z), -0.85, 0.85);
        const targetPitch = THREE.MathUtils.clamp(Math.atan2(this._tmpLocalTarget.y, horizDist), -0.45, 1.15);

        const lerpFactor = Math.min(1, dt * 3.8);
        this.camYaw += (targetYaw - this.camYaw) * lerpFactor;
        this.camPitch += (targetPitch - this.camPitch) * lerpFactor;
      }
    }

    this.crane.camera.rotation.order = 'YXZ';
    this.crane.camera.rotation.y = this.camYaw;
    this.crane.camera.rotation.x = this.camPitch;

    const areaId = this.physics.currentArea;
    if (areaId !== this.lastSyncedArea) {
      this.elAreaSelect.value = areaId;
      this.lastSyncedArea = areaId;
    }

    const deg = (this.crane.boomAngle * 180) / Math.PI;
    this.valAngle.textContent = `${deg.toFixed(1)}°`;
    this.valLength.textContent = `${this.crane.boomLength.toFixed(1)}/${this.crane.maxBoomLength}m`;
    const mass = this.physics.attachedCargo ? this.physics.attachedCargo.mass : 0;
    this.valLoad.textContent = `${mass.toFixed(1)}t`;
    this.valWind.textContent = `${this.physics.currentWindSpeed.toFixed(1)}m/s`;
    const kmh = Math.abs(this.physics.speed) * 3.6;
    this.valSpeed.textContent = `${Math.round(kmh)} km/h`;

    // フックカメラ枠内の床までの残り高さ表示
    this.elHookHeight.textContent = `高 ${this.physics.hookClearance.toFixed(1)}m`;

    const mission = this.world.missions[areaId];
    if (mission) {
      this.elMissionBox.classList.remove('hidden');
      this.elMissionBox.classList.toggle('cleared', !!mission.cleared);
      this.elMissionTitle.textContent = mission.cleared ? `${mission.title}[達成]` : mission.title;

      const parked = this.world.isInParkingZone(areaId);
      this.elMissionParking.classList.toggle('hidden', !parked);

      this.elMissionProgress.textContent = `${mission.done}/${mission.total}`;
      if (areaId === 'namba') {
        this.elMissionTimer.classList.remove('hidden');
        this.elMissionTimer.textContent = mission.failed
          ? '時間切'
          : `${Math.ceil(mission.timeLeft)}s`;
      } else {
        this.elMissionTimer.classList.add('hidden');
      }
    } else {
      this.elMissionBox.classList.add('hidden');
    }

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

    if (this.physics.isOverload) {
      this.elAlert.textContent = '過負荷警報：ブームを縮めるか起こして下さい';
      this.elAlert.classList.remove('info', 'hidden');
    } else if (!this.alertTimer) {
      this.elAlert.classList.add('hidden');
    }

    this._drawMinimap();
  }

  _drawMinimap() {
    const ctx = this.minimapCtx;
    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;

    // 方位統一：北(-Z)が上、南(+Z)が下（心斎橋〜道頓堀〜難波）
    const toX = (wx) => w * 0.5 + (wx / 160) * w;
    const toY = (wz) => ((wz + 145) / 295) * h;

    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, w, h);

    // 道頓堀川（Z = 38〜56）
    ctx.fillStyle = '#1b506b';
    ctx.fillRect(0, toY(38), w, toY(56) - toY(38));

    // 御堂筋＆交差大通り（長堀通 Z=-58、難波通 Z=124）
    ctx.fillStyle = '#2d343e';
    ctx.fillRect(toX(-16), 0, toX(16) - toX(-16), h);
    ctx.fillRect(0, toY(-66), w, toY(-50) - toY(-66));
    ctx.fillRect(0, toY(116), w, toY(132) - toY(116));

    // 工事区画ポケット（道頓堀・難波）
    ctx.fillStyle = '#232a33';
    ctx.fillRect(toX(-45), toY(0), toX(-16) - toX(-45), toY(36) - toY(0));
    ctx.fillRect(toX(16), toY(68), toX(47) - toX(16), toY(112) - toY(68));

    // 地名ラベル
    ctx.font = 'bold 9px Meiryo, sans-serif';
    ctx.fillStyle = '#9ca3af';
    ctx.fillText('心斎橋', toX(-64), toY(-76));
    ctx.fillText('道頓堀', toX(-72), toY(20));
    ctx.fillText('難波', toX(36), toY(106));

    // 停車枠
    for (const pz of this.world.parkingZones) {
      ctx.strokeStyle = pz.occupied ? '#4ade80' : '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(toX(pz.x) - 3.5, toY(pz.z) - 3.5, 7, 7);
    }

    // ターゲット枠
    for (const z of this.world.zones) {
      ctx.strokeStyle = z.completed ? '#22c55e' : `#${z.baseColor.toString(16).padStart(6, '0')}`;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(
        toX(z.x - z.w / 2),
        toY(z.z - z.d / 2),
        Math.max(4, (z.w / 160) * w),
        Math.max(4, (z.d / 295) * h)
      );
    }

    // 荷物
    for (const c of this.world.cargos) {
      ctx.fillStyle = c.completed ? '#22c55e' : `#${c.pairColor.toString(16).padStart(6, '0')}`;
      ctx.fillRect(toX(c.mesh.position.x) - 1.8, toY(c.mesh.position.z) - 1.8, 3.6, 3.6);
    }

    // 自車とブーム方向
    const cx = toX(this.crane.root.position.x);
    const cy = toY(this.crane.root.position.z);
    const tip = this.crane.getBoomTipWorldPosition();

    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(toX(tip.x), toY(tip.z));
    ctx.stroke();

    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
}
