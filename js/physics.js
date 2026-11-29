import * as THREE from 'three';

export class CranePhysics {
  constructor(crane, world, audio) {
    this.crane = crane;
    this.world = world;
    this.audio = audio;

    this.mode = 'drive'; // 'drive' | 'work'
    this.gear = 'D';     // 'D' | 'R'
    this.speed = 0;      // m/s
    this.heading = 0;    // rad

    // カメラ揺れ・サスペンション
    this.pitchOffset = 0;
    this.rollOffset = 0;
    this.timeAcc = 0;

    // フック振り子物理
    this.hookPos = new THREE.Vector3();
    this.hookVel = new THREE.Vector3();
    this.attachedCargo = null;
    this.riggingCandidate = null;
    this.isOverload = false;
    this.overloadRatio = 0;

    // 初期フック位置設定
    const tip = this.crane.getBoomTipWorldPosition();
    this.hookPos.copy(tip).add(new THREE.Vector3(0, -this.crane.ropeLength, 0));
    this.crane.updateHookVisual(tip, this.hookPos, false);
  }

  setMode(newMode) {
    if (this.mode === newMode) return { ok: true };
    if (newMode === 'drive' && this.attachedCargo) {
      return { ok: false, message: '荷物を外してから走行へ切替えて下さい' };
    }
    if (newMode === 'work' && Math.abs(this.speed) > 0.6) {
      return { ok: false, message: '完全停止してから作業へ切替えて下さい' };
    }

    this.mode = newMode;
    this.speed = 0;
    this.audio.playOutriggerSequence(newMode === 'work');
    return { ok: true };
  }

  toggleGear() {
    this.gear = this.gear === 'D' ? 'R' : 'D';
    return this.gear;
  }

  // 手動「玉掛 / 外す」実行
  toggleRigging() {
    if (this.mode !== 'work') return;

    if (this.attachedCargo) {
      // 解除（空中で外すと物理落下する）
      const cargo = this.attachedCargo;
      cargo.attached = false;
      cargo.vel.copy(this.hookVel);
      this.attachedCargo = null;
      this.audio.playRiggingSound(false);
    } else if (this.riggingCandidate) {
      // 玉掛け装着
      this.attachedCargo = this.riggingCandidate;
      this.attachedCargo.attached = true;
      this.attachedCargo.vel.set(0, 0, 0);
      this.audio.playRiggingSound(true);
    }
  }

  step(dt, input) {
    const safeDt = Math.min(dt, 0.05);
    this.timeAcc += safeDt;

    // アウトリガー昇降アニメ
    const targetLift = this.mode === 'work' ? 0.34 : 0.0;
    this.crane.outriggerLift += (targetLift - this.crane.outriggerLift) * Math.min(1, safeDt * 4.5);

    let hydroLoad = 0;
    let rpmFactor = 0;

    if (this.mode === 'drive') {
      rpmFactor = this._updateDriving(safeDt, input);
    } else {
      hydroLoad = this._updateCraneControls(safeDt, input);
      rpmFactor = hydroLoad * 0.55;
    }

    // 過負荷チェック（モーメント計算）
    this._checkOverload(safeDt);

    // エンジン微振動
    const vibY = Math.sin(this.timeAcc * 42) * 0.0025 * (1 + rpmFactor * 1.5);

    // 形状更新
    this.crane.updateGeometry(
      this.mode === 'work' ? input.leftX : 0,
      this.mode === 'work' ? input.leftY : 0,
      this.mode === 'work' ? input.rightX : 0,
      this.mode === 'work' ? input.rightY : 0,
      this.pitchOffset,
      this.rollOffset,
      vibY
    );

    // ワイヤーと荷物の振り子物理
    this._updatePendulumAndCargos(safeDt);

    // サウンド更新
    this.audio.updateEngine(rpmFactor, hydroLoad);
    this.audio.setOverloadAlarm(this.isOverload);
  }

  _updateDriving(dt, input) {
    // ステアリング
    const steerInput = (input.steerLeft ? 1 : 0) - (input.steerRight ? 1 : 0);
    const maxSteer = 0.52;
    const targetSteer = steerInput * maxSteer;
    this.crane.steerAngle += (targetSteer - this.crane.steerAngle) * Math.min(1, dt * 6.0);

    // アクセル・ブレーキ
    const dir = this.gear === 'D' ? 1 : -1;
    let targetPitch = 0;

    if (input.brake) {
      const decel = 14.0 * dt;
      if (Math.abs(this.speed) <= decel) {
        this.speed = 0;
      } else {
        this.speed -= Math.sign(this.speed) * decel;
        targetPitch = -Math.sign(this.speed) * 0.028;
      }
    } else if (input.accel) {
      const accel = 6.2 * dt;
      this.speed += dir * accel;
      const maxSpd = this.gear === 'D' ? 11.5 : 5.5;
      this.speed = THREE.MathUtils.clamp(this.speed, -maxSpd, maxSpd);
      targetPitch = dir * 0.022;
    } else {
      // 自然減速
      this.speed *= Math.max(0, 1 - 1.8 * dt);
      if (Math.abs(this.speed) < 0.04) this.speed = 0;
    }

    // 車体移動（前方はローカル -Z）
    if (Math.abs(this.speed) > 0.01) {
      const wheelBase = 3.7;
      const angularVel = (this.speed / wheelBase) * Math.tan(this.crane.steerAngle);
      this.heading += angularVel * dt;

      const forwardX = -Math.sin(this.heading);
      const forwardZ = -Math.cos(this.heading);

      const nextX = this.crane.root.position.x + forwardX * this.speed * dt;
      const nextZ = this.crane.root.position.z + forwardZ * this.speed * dt;

      // ヤード境界クランプ（±54m）
      const limit = 54;
      if (Math.abs(nextX) < limit && Math.abs(nextZ) < limit) {
        this.crane.root.position.x = nextX;
        this.crane.root.position.z = nextZ;
      } else {
        this.speed = 0;
      }

      this.crane.root.rotation.y = this.heading;
      this.crane.wheelSpin -= (this.speed * dt) / 0.68;
    }

    this.pitchOffset += (targetPitch - this.pitchOffset) * Math.min(1, dt * 7);
    this.rollOffset += (-this.crane.steerAngle * this.speed * 0.004 - this.rollOffset) * Math.min(1, dt * 6);

    return Math.min(1, Math.abs(this.speed) / 11.5 + (input.accel ? 0.25 : 0));
  }

  _updateCraneControls(dt, input) {
    // 旋回（左スティックX：左で反時計回り+、右で時計回り-）
    const slewSpeed = 0.68;
    this.crane.slewAngle -= input.leftX * slewSpeed * dt;

    // 起伏（左スティックY：上で起こす+、下で倒す-）
    const luffSpeed = 0.36;
    this.crane.boomAngle = THREE.MathUtils.clamp(
      this.crane.boomAngle + input.leftY * luffSpeed * dt,
      0.12, 1.34
    );

    // 伸縮（右スティックX：右で伸+、左で縮-）
    const extSpeed = 4.2;
    this.crane.boomLength = THREE.MathUtils.clamp(
      this.crane.boomLength + input.rightX * extSpeed * dt,
      10.0, 28.0
    );

    // 巻上・巻下（右スティックY：上で巻上＝短く、下で巻下＝長く）
    const hoistSpeed = 5.5;
    this.crane.ropeLength = THREE.MathUtils.clamp(
      this.crane.ropeLength - input.rightY * hoistSpeed * dt,
      1.6, 28.0
    );

    // 負荷に応じた車体のわずかなたわみ
    const loadTilt = this.attachedCargo ? Math.min(0.045, this.overloadRatio * 0.032) : 0;
    const tiltDir = this.crane.slewAngle;
    const targetPitch = -Math.cos(tiltDir) * loadTilt;
    const targetRoll = Math.sin(tiltDir) * loadTilt;
    this.pitchOffset += (targetPitch - this.pitchOffset) * Math.min(1, dt * 5);
    this.rollOffset += (targetRoll - this.rollOffset) * Math.min(1, dt * 5);

    const mag = Math.hypot(input.leftX, input.leftY) + Math.hypot(input.rightX, input.rightY);
    return Math.min(1, mag);
  }

  _checkOverload(dt) {
    if (!this.attachedCargo) {
      this.isOverload = false;
      this.overloadRatio = 0;
      return;
    }
    const radius = Math.cos(this.crane.boomAngle) * this.crane.boomLength;
    const moment = this.attachedCargo.mass * radius; // トン・メートル
    const ratedMoment = 115.0; // 定格モーメント
    this.overloadRatio = moment / ratedMoment;
    this.isOverload = this.overloadRatio > 1.0;
  }

  _updatePendulumAndCargos(dt) {
    const tip = this.crane.getBoomTipWorldPosition();
    const gravity = 9.81;

    // 振り子物理（荷振れ止めが自然に効く距離拘束＋速度積分）
    this.hookVel.y -= gravity * dt;

    // 空気抵抗・減衰（吊り荷が重いほど揺れが残りやすい）
    const damping = this.attachedCargo ? 0.992 : 0.982;
    this.hookVel.multiplyScalar(Math.pow(damping, dt * 60));

    this.hookPos.addScaledVector(this.hookVel, dt);

    // ワイヤー長さ拘束
    const diff = new THREE.Vector3().subVectors(this.hookPos, tip);
    const dist = diff.length();
    if (dist > this.crane.ropeLength && dist > 0.001) {
      const dir = diff.divideScalar(dist);
      this.hookPos.copy(tip).addScaledVector(dir, this.crane.ropeLength);

      // ワイヤー方向の張り出し速度成分を打ち消す（張力）
      const radialVel = this.hookVel.dot(dir);
      if (radialVel > 0) {
        this.hookVel.addScaledVector(dir, -radialVel);
      }
    }

    // 地面および積載物との衝突（フック最低高さ）
    const minHookY = this.attachedCargo ? this.attachedCargo.size.y + 0.65 : 0.72;
    let floorY = 0;
    if (this.attachedCargo) {
      floorY = this.world.getSupportHeight(this.hookPos.x, this.hookPos.z, this.attachedCargo);
    }

    if (this.hookPos.y < floorY + minHookY) {
      const impactSpeed = Math.abs(this.hookVel.y);
      if (impactSpeed > 1.2) {
        this.audio.playImpact(impactSpeed * 0.25);
      }
      this.hookPos.y = floorY + minHookY;
      this.hookVel.y = 0;
      // 接地摩擦で横揺れを減衰
      this.hookVel.x *= 0.85;
      this.hookVel.z *= 0.85;
    }

    // 吊り荷の追従・自由落下物理
    let bestCandidate = null;
    let bestDist = 2.4; // 玉掛け可能距離

    for (const cargo of this.world.cargos) {
      if (cargo.attached) {
        cargo.mesh.position.set(
          this.hookPos.x,
          this.hookPos.y - 0.65 - cargo.size.y * 0.5,
          this.hookPos.z
        );
        cargo.mesh.rotation.y = this.crane.root.rotation.y + this.crane.slewAngle;
        cargo.setHighlight(false);
      } else {
        // 未装着荷物の重力落下（空中で外したとき用）
        const supportH = this.world.getSupportHeight(cargo.mesh.position.x, cargo.mesh.position.z, cargo);
        const targetY = supportH + cargo.size.y * 0.5;
        if (cargo.mesh.position.y > targetY + 0.01 || cargo.vel.lengthSq() > 0.001) {
          cargo.vel.y -= gravity * dt;
          cargo.mesh.position.addScaledVector(cargo.vel, dt);
          if (cargo.mesh.position.y <= targetY) {
            if (Math.abs(cargo.vel.y) > 1.0) {
              this.audio.playImpact(Math.abs(cargo.vel.y) * 0.28);
            }
            cargo.mesh.position.y = targetY;
            cargo.vel.set(0, 0, 0);
          }
        }

        // 玉掛候補の探索（荷物上面の吊りリングとの距離）
        if (!this.attachedCargo && this.mode === 'work') {
          const ringPos = new THREE.Vector3(
            cargo.mesh.position.x,
            cargo.mesh.position.y + cargo.size.y * 0.5 + 0.2,
            cargo.mesh.position.z
          );
          const d = this.hookPos.distanceTo(ringPos);
          if (d < bestDist) {
            bestDist = d;
            bestCandidate = cargo;
          }
        }
        cargo.setHighlight(false);
      }
    }

    this.riggingCandidate = bestCandidate;
    if (this.riggingCandidate) {
      this.riggingCandidate.setHighlight(true);
    }

    this.crane.updateHookVisual(tip, this.hookPos, !!this.attachedCargo);
  }
}
