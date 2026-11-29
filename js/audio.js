export class CraneAudio {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.engineOsc = null;
    this.engineSubOsc = null;
    this.engineGain = null;
    this.hydroOsc = null;
    this.hydroGain = null;
    this.alarmInterval = null;
    this.initialized = false;
  }

  init() {
    if (this.initialized) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioCtx();

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.45;
    this.masterGain.connect(this.ctx.destination);

    // ディーゼルエンジン（低周波ノコギリ波＋ローパスフィルタ）
    const engineFilter = this.ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 180;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.22;

    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 38;

    this.engineSubOsc = this.ctx.createOscillator();
    this.engineSubOsc.type = 'triangle';
    this.engineSubOsc.frequency.value = 19;

    this.engineOsc.connect(engineFilter);
    this.engineSubOsc.connect(engineFilter);
    engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);

    this.engineOsc.start();
    this.engineSubOsc.start();

    // 油圧ポンプ音（クレーン操作時）
    const hydroFilter = this.ctx.createBiquadFilter();
    hydroFilter.type = 'bandpass';
    hydroFilter.frequency.value = 420;
    hydroFilter.Q.value = 3.0;

    this.hydroGain = this.ctx.createGain();
    this.hydroGain.gain.value = 0.0;

    this.hydroOsc = this.ctx.createOscillator();
    this.hydroOsc.type = 'sawtooth';
    this.hydroOsc.frequency.value = 140;

    this.hydroOsc.connect(hydroFilter);
    hydroFilter.connect(this.hydroGain);
    this.hydroGain.connect(this.masterGain);
    this.hydroOsc.start();

    this.initialized = true;
  }

  updateEngine(rpmFactor = 0, hydroLoad = 0) {
    if (!this.initialized) return;
    const now = this.ctx.currentTime;
    const targetFreq = 36 + Math.min(1, Math.max(0, rpmFactor)) * 48;
    this.engineOsc.frequency.setTargetAtTime(targetFreq, now, 0.08);
    this.engineSubOsc.frequency.setTargetAtTime(targetFreq * 0.5, now, 0.08);

    const hLoad = Math.min(1, Math.max(0, hydroLoad));
    this.hydroGain.gain.setTargetAtTime(hLoad * 0.14, now, 0.05);
    this.hydroOsc.frequency.setTargetAtTime(130 + hLoad * 95, now, 0.06);
  }

  playOutriggerSequence(isDeploying = true) {
    if (!this.initialized) return;
    const now = this.ctx.currentTime;

    const motorOsc = this.ctx.createOscillator();
    const motorGain = this.ctx.createGain();
    motorOsc.type = 'sawtooth';
    motorOsc.frequency.setValueAtTime(isDeploying ? 160 : 240, now);
    motorOsc.frequency.linearRampToValueAtTime(isDeploying ? 260 : 140, now + 0.7);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 600;

    motorGain.gain.setValueAtTime(0.01, now);
    motorGain.gain.linearRampToValueAtTime(0.18, now + 0.1);
    motorGain.gain.setValueAtTime(0.18, now + 0.65);
    motorGain.gain.exponentialRampToValueAtTime(0.001, now + 0.85);

    motorOsc.connect(filter);
    filter.connect(motorGain);
    motorGain.connect(this.masterGain);
    motorOsc.start(now);
    motorOsc.stop(now + 0.9);

    this._playMetalClank(now + 0.78, isDeploying ? 0.5 : 0.35);

    const beepOsc = this.ctx.createOscillator();
    const beepGain = this.ctx.createGain();
    beepOsc.type = 'sine';
    beepOsc.frequency.value = isDeploying ? 1180 : 880;
    beepGain.gain.setValueAtTime(0.001, now + 0.95);
    beepGain.gain.linearRampToValueAtTime(0.16, now + 0.97);
    beepGain.gain.exponentialRampToValueAtTime(0.001, now + 1.25);

    beepOsc.connect(beepGain);
    beepGain.connect(this.masterGain);
    beepOsc.start(now + 0.95);
    beepOsc.stop(now + 1.28);
  }

  playRiggingSound(attached = true) {
    if (!this.initialized) return;
    const now = this.ctx.currentTime;
    this._playMetalClank(now, 0.35);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(attached ? 640 : 420, now + 0.05);
    osc.frequency.exponentialRampToValueAtTime(attached ? 920 : 280, now + 0.18);
    gain.gain.setValueAtTime(0.15, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now + 0.05);
    osc.stop(now + 0.22);
  }

  playImpact(strength = 0.5) {
    if (!this.initialized) return;
    this._playMetalClank(this.ctx.currentTime, Math.min(0.8, Math.max(0.1, strength)));
  }

  playMissionClear() {
    if (!this.initialized) return;
    const now = this.ctx.currentTime;
    const notes = [587.33, 739.99, 880.0, 1174.66];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.11;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.18, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.35);
    });
  }

  setOverloadAlarm(active) {
    if (!this.initialized) return;
    if (active && !this.alarmInterval) {
      this.alarmInterval = setInterval(() => {
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'square';
        osc.frequency.value = 1650;
        gain.gain.setValueAtTime(0.12, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.14);
      }, 280);
    } else if (!active && this.alarmInterval) {
      clearInterval(this.alarmInterval);
      this.alarmInterval = null;
    }
  }

  _playMetalClank(time, volume) {
    const bufferSize = this.ctx.sampleRate * 0.22;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (this.ctx.sampleRate * 0.04));
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 320;
    filter.Q.value = 1.8;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.2);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(time);
  }
}
