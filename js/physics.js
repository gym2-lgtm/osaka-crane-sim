import * as THREE from 'three';

export class CranePhysics {
  constructor(crane, world, audio) {
    this.crane = crane;
    this.world = world;
    this.audio = audio;

    this.mode = 'drive';
    this.gear = 'D';
    this.speed = 0;
    this.heading = 0;

    this.pitchOffset = 0;
    this.rollOffset = 0;
    this.timeAcc = 0;

    this.hookPos = new THREE.Vector3();
    this.hookVel = new THREE.Vector3();
    this.attachedCargo = null;
    this.riggingCandidate = null;
    this.isOverload = false;
    this.overloadRatio = 0;
    this.currentWindSpeed = 0;
    this.currentArea = 'midosuji';

    this.teleportToArea('midosuji', true);
  }

  teleportToArea(areaId, silent = false) {
    const sp = this.world.getSpawnPoint(areaId);
    if (this.attachedCargo) {
      this.attachedCargo.attached = false;
      this.attachedCargo = null;
    }

    this.mode = 'drive';
    this.gear = 'D';
    this.speed = 0;
    this.heading = sp.heading;
    this.crane.root.position.set(sp.x, 0, sp.z);
    this.crane.root.rotation.y = sp.heading;
    this.crane.slewAngle = 0;
    this.crane.boomAngle = 0.72;
    this.crane.boomLength = 12.0;
    this.crane.ropeLength = 5.5;
    this.crane.outriggerLift = 0;
    this.crane.updateGeometry(0, 0, 0, 0, 0, 0, 0);

    const tip = this.crane.getBoomTipWorldPosition();
    this.hookPos.copy(tip).add(new THREE.Vector3(0, -this.crane.ropeLength, 0));
    this.hookVel.set(0, 0, 0);
    this.crane.updateHookVisual(tip, this.hookPos, false, 0, false);
    this.currentArea = areaId;

    if (!silent) {
      this.audio.playImpact(0.18);
    }
  }

  setMode(newMode) {
    if (this.mode === newMode) return { ok: true };
    if (newMode === 'drive' && this.attachedCargo) {
      return { ok: false, message: '荷物を外してから走行へ切替えて下さい' };
    }
    if (newMode === 'work' && Math.abs(this.speed) > 0.8) {
      return { ok: false, message: '完全停止してから作業へ切替えて下さい' };
    }

    this.mode = newMode;
    this.speed = 0;

    // 対策A：走行モードへ切り替えた瞬間に上部旋回体を即座に正面(0°)へ完全固定
    if (newMode === 'drive') {
      this.crane.slewAngle = 0;
      this.gear = 'D';
      this.crane.updateGeometry(0, 0, 0, 0, 0, 0, 0);
      const tip = this.crane.getBoomTipWorldPosition();
      this.hookPos.copy(tip).add(new THREE.Vector3(0, -Math.min(this.crane.ropeLength, 6.0), 0));
      this.hookVel.set(0, 0, 0);
    }

    this.audio.playOutriggerSequence(newMode === 'work');
    return { ok: true };
  }

  toggleGear() {
    this.gear = this.gear === 'D' ? 'R' : 'D';
    return this.gear;
  }

  toggleRigging() {
    if (this.mode !== 'work') return;

    if (this.attachedCargo) {
      const cargo = this.attachedCargo;
      cargo.attached = false;
      cargo.vel.copy(this.hookVel);
      cargo.warnedImpact = false;
      this.attachedCargo = null;
      this.audio.playRiggingSound(false);
    } else if (this.riggingCandidate) {
      this.attachedCargo = this.riggingCandidate;
      this.attachedCargo.attached = true;
      this.attachedCargo.vel.set(0, 0, 0);
      this.attachedCargo.lastImpactSpeed = 0;
      this.attachedCargo.warnedImpact = false;
      this.audio.playRiggingSound(true);
    }
  }

  resetCurrentAreaCargos() {
    if (this.attachedCargo && this.attachedCargo.areaId === this.currentArea) {
      this.attachedCargo.attached = false;
      this.attachedCargo = null;
    }
    this.world.resetAreaCargos(this.currentArea);
  }

  step(dt, input, onNotify) {
    const safeDt = Math.min(dt, 0.05);
    this.timeAcc += safeDt;

    const targetLift = this.mode === 'work' ? 0.34 : 0.0;
    this.crane.outriggerLift += (targetLift - this.crane.outriggerLift) * Math.min(1, safeDt * 4.5);

    let hydroLoad = 0;
    let rpmFactor = 0;

    if (this.mode === 'drive') {
      // 走行中は常に上部旋回体を車体正面(0°)に完全固定
      this.crane.slewAngle = 0;
      rpmFactor = this._updateDriving(safeDt, input);
    } else {
      hydroLoad = this._updateCraneControls(safeDt, input);
      rpmFactor = hydroLoad * 0.45;
    }

    this.currentArea = this.world.getAreaAt(
      this.crane.root.position.x,
      this.crane.root.position.z
    );

    this._checkOverload();

    const vibY = Math.sin(this.timeAcc * 38) * 0.002 * (1 + rpmFactor * 1.4);
    this.crane.updateGeometry(
      this.mode === 'work' ? input.leftX : 0,
      this.mode === 'work' ? input.leftY : 0,
      this.mode === 'work' ? input.rightX : 0,
      this.mode === 'work' ? input.rightY : 0,
      this.pitchOffset,
      this.rollOffset,
      vibY
    );

    this._updatePendulumAndCargos(safeDt);

    this.world.updateMissions(
      safeDt,
      this.currentArea,
      this.mode,
      this.attachedCargo,
      (msg, isClear) => {
        if (isClear) this.audio.playMissionClear();
        if (onNotify) onNotify(msg, isClear);
      }
    );

    this.audio.updateEngine(rpmFactor, hydroLoad);
    this.audio.setOverloadAlarm(this.isOverload);
  }

  _updateDriving(dt, input) {
    // 対策B-1：左右ボタンで正面の向きを自在に回し、前進で100%画面真正面へ進む
    const steerInput = (input.steerLeft ? 1 : 0) - (input.steerRight ? 1 : 0);
    const maxSteer = 0.52;
    const targetSteer = steerInput * maxSteer;
    this.crane.steerAngle += (targetSteer - this.crane.steerAngle) * Math.min(1, dt * 8.0);

    if (steerInput !== 0) {
      const turnRate = 1.25;
      this.heading += steerInput * turnRate * dt;
      this.crane.root.rotation.y = this.heading;
    }

    const dir = this.gear === 'D' ? 1 : -1;
    let targetPitch = 0;

    if (input.brake) {
      const decel = 20.0 * dt;
      if (Math.abs(this.speed) <= decel) {
        this.speed = 0;
      } else {
        this.speed -= Math.sign(this.speed) * decel;
        targetPitch = -Math.sign(this.speed) * 0.024;
      }
    } else if (input.accel) {
      // 逆方向へ動いていた場合は即座に制動して目標方向へ加速
      const isReversing = this.speed !== 0 && Math.sign(this.speed) !== dir;
      const accel = (isReversing ? 18.0 : 8.5) * dt;
      this.speed += dir * accel;
      const maxSpd = this.gear === 'D' ? 15.0 : 6.5;
      this.speed = THREE.MathUtils.clamp(this.speed, -maxSpd, maxSpd);
      targetPitch = dir * 0.02;
    } else {
      this.speed *= Math.max(0, 1 - 3.0 * dt);
      if (Math.abs(this.speed) < 0.05) this.speed = 0;
    }

    if (Math.abs(this.speed) > 0.01) {
      // 車体正面（ローカル -Z）のワールド方向ベクトルへ確実に移動
      const forwardX = -Math.sin(this.heading);
      const forwardZ = -Math.cos(this.heading);

      const rawX = this.crane.root.position.x + forwardX * this.speed * dt;
      const rawZ = this.crane.root.position.z + forwardZ * this.speed * dt;

      const resolved = this.world.resolveDriveCollision(rawX, rawZ, 2.3);
      this.crane.root.position.x = resolved.x;
      this.crane.root.position.z = resolved.z;
      if (resolved.hit) {
        if (Math.abs(this.speed) > 3.0) {
          this.audio.playImpact(0.3);
        }
        this.speed *= 0.25;
      }

      this.crane.root.rotation.y = this.heading;
      this.crane.wheelSpin -= (this.speed * dt) / 0.68;
    }

    this.pitchOffset += (targetPitch - this.pitchOffset) * Math.min(1, dt * 7);
    this.rollOffset += (-this.crane.steerAngle * Math.min(8, Math.abs(this.speed)) * 0.003 - this.rollOffset) * Math.min(1, dt * 6);

    const activeMove = (Math.abs(this.speed) / 15.0) + (input.accel ? 0.2 : 0) + (steerInput !== 0 ? 0.12 : 0);
    return Math.min(1, activeMove);
  }

  _updateCraneControls(dt, input) {
    const slewSpeed = 0.75;
    this.crane.slewAngle -= input.leftX * slewSpeed * dt;

    const luffSpeed = 0.42;
    this.crane.boomAngle = THREE.MathUtils.clamp(
      this.crane.boomAngle + input.leftY * luffSpeed * dt,
      0.10, 1.38
    );

    // 対策2：ブーム最大リーチ36.0mへ延長＋伸縮スピードを大幅アップ (4.8 -> 8.5 m/s)
    const extSpeed = 8.5;
    this.crane.boomLength = THREE.MathUtils.clamp(
      this.crane.boomLength + input.rightX * extSpeed * dt,
      10.0, this.crane.maxBoomLength
    );

    // 高所36mブームでも素早く地面まで届く巻上・巻下スピード (6.0 -> 8.0 m/s、最大38m)
    const hoistSpeed = 8.0;
    this.crane.ropeLength = THREE.MathUtils.clamp(
      this.crane.ropeLength - input.rightY * hoistSpeed * dt,
      1.6, 38.0
    );

    const loadTilt = this.attachedCargo ? Math.min(0.04, this.overloadRatio * 0.025) : 0;
    const tiltDir = this.crane.slewAngle;
    const targetPitch = -Math.cos(tiltDir) * loadTilt;
    const targetRoll = Math.sin(tiltDir) * loadTilt;
    this.pitchOffset += (targetPitch - this.pitchOffset) * Math.min(1, dt * 5);
    this.rollOffset += (targetRoll - this.rollOffset) * Math.min(1, dt * 5);

    const mag = Math.hypot(input.leftX, input.leftY) + Math.hypot(input.rightX, input.rightY);
    return Math.min(1, mag);
  }

  _checkOverload() {
    if (!this.attachedCargo) {
      this.isOverload = false;
      this.overloadRatio = 0;
      return;
    }
    const radius = Math.cos(this.crane.boomAngle) * this.crane.boomLength;
    const moment = this.attachedCargo.mass * radius;
    // 36mロングブーム化に合わせて定格モーメントも適正化
    const ratedMoment = 210.0;
    this.overloadRatio = moment / ratedMoment;
    this.isOverload = this.overloadRatio > 1.0;
  }

  _updatePendulumAndCargos(dt) {
    const tip = this.crane.getBoomTipWorldPosition();
    const gravity = 9.81;

    const wind = this.world.getWindAt(this.hookPos.x, this.hookPos.z, this.timeAcc);
    this.currentWindSpeed = wind.speed;

    this.hookVel.y -= gravity * dt;

    if (this.mode === 'work' && wind.speed > 0.2) {
      const sailFactor = this.attachedCargo
        ? (this.attachedCargo.size.y * Math.max(this.attachedCargo.size.x, this.attachedCargo.size.z)) /
          (this.attachedCargo.mass * 10.5)
        : 0.04;
      this.hookVel.x += wind.wx * sailFactor * dt;
      this.hookVel.z += wind.wz * sailFactor * dt;
    }

    const damping = this.attachedCargo ? 0.99 : 0.98;
    this.hookVel.multiplyScalar(Math.pow(damping, dt * 60));

    this.hookPos.addScaledVector(this.hookVel, dt);

    const diff = new THREE.Vector3().subVectors(this.hookPos, tip);
    const dist = diff.length();
    if (dist > this.crane.ropeLength && dist > 0.001) {
      const dir = diff.divideScalar(dist);
      this.hookPos.copy(tip).addScaledVector(dir, this.crane.ropeLength);

      const radialVel = this.hookVel.dot(dir);
      if (radialVel > 0) {
        this.hookVel.addScaledVector(dir, -radialVel);
      }
    }

    const minHookY = this.attachedCargo ? this.attachedCargo.size.y + 0.65 : 0.72;
    const floorY = this.world.getSupportHeight(this.hookPos.x, this.hookPos.z, this.attachedCargo);

    if (this.hookPos.y < floorY + minHookY) {
      const impactSpeed = Math.abs(this.hookVel.y);
      if (this.attachedCargo && impactSpeed > 0.25) {
        this.attachedCargo.lastImpactSpeed = Math.max(this.attachedCargo.lastImpactSpeed, impactSpeed);
      }
      if (impactSpeed > 1.2) {
        this.audio.playImpact(impactSpeed * 0.22);
      }
      this.hookPos.y = floorY + minHookY;
      this.hookVel.y = 0;
      this.hookVel.x *= 0.84;
      this.hookVel.z *= 0.84;
    }

    let bestCandidate = null;
    let bestDist = 3.0;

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
        const supportH = this.world.getSupportHeight(cargo.mesh.position.x, cargo.mesh.position.z, cargo);
        const targetY = supportH + cargo.size.y * 0.5;
        if (cargo.mesh.position.y > targetY + 0.01 || cargo.vel.lengthSq() > 0.001) {
          cargo.vel.y -= gravity * dt;
          cargo.mesh.position.addScaledVector(cargo.vel, dt);
          if (cargo.mesh.position.y <= targetY) {
            const impact = Math.abs(cargo.vel.y);
            if (impact > 0.3) {
              cargo.lastImpactSpeed = Math.max(cargo.lastImpactSpeed, impact);
            }
            if (impact > 1.0) {
              this.audio.playImpact(impact * 0.24);
            }
            cargo.mesh.position.y = targetY;
            cargo.vel.set(0, 0, 0);
          }
        }

        if (!this.attachedCargo && this.mode === 'work') {
          const ringPos = new THREE.Vector3(
            cargo.mesh.position.x,
            cargo.mesh.position.y + cargo.size.y * 0.5 + 0.3,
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

    this.crane.updateHookVisual(tip, this.hookPos, !!this.attachedCargo, floorY, this.mode === 'work');
  }
}
