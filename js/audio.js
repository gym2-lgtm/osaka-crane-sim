export class CraneAudio {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.engineOsc = null;
    this.engineSubOsc = null;
    this.engineGain = null;
    this.rumbleGain = null;
    this.hydroOsc = null;
    this.hydroGain = null;
    this.alarmInterval = null;
    this.initialized = false;
    this.muted = false;
  }

  init() {
    if (this.initialized) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioCtx();

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.36;
    this.masterGain.connect(this.ctx.destination);

    // 柔らかいディーゼル重低音（耳障りな高次倍音を排除した正弦波＋三角波＋ローパス）
    const engineFilter = this.ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 95;
    engineFilter.Q.value = 0.7;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.055; // アイドリングは控えめで耳に優しい音量

    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'triangle';
    this.engineOsc.frequency.value = 46;

    this.engineSubOsc = this.ctx.createOscillator();
    this.engineSubOsc.type = 'sine';
    this.engineSubOsc.frequency.value = 28;

    this.engineOsc.connect(engineFilter);
    this.engineSubOsc.connect(engineFilter);
    engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);

    this.engineOsc.start();
    this.engineSubOsc.start();

    // エンジンの低い空気振動（ブラウンノイズ風の超低域ゴロゴロ感）
    const noiseLen = this.ctx.sampleRate * 2;
    const noiseBuf = this.ctx.createBuffer(1, noiseLen, this.ctx.sampleRate);
    const out = noiseBuf.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < noiseLen; i++) {
      const white = Math.random() * 2 - 1;
      out[i] = (lastOut + 0.03 * white) / 1.03;
      lastOut = out[i];
      out[i] *= 2.8;
    }
    const rumbleSrc = this.ctx.createBufferSource();
    rumbleSrc.buffer = noiseBuf;
    rumbleSrc.loop = true;

    const rumbleFilter = this.ctx.createBiquadFilter();
    rumbleFilter.type = 'lowpass';
    rumbleFilter.frequency.value = 85;

    this.rumbleGain = this.ctx.createGain();
    this.rumbleGain.gain.value = 0.05;

    rumbleSrc.connect(rumbleFilter);
    rumbleFilter.connect(this.rumbleGain);
    this.rumbleGain.connect(this.masterGain);
    rumbleSrc.start();

    // 油圧ポンプ音（操作時のみ滑らかに鳴る柔らかい三角波）
    const hydroFilter = this.ctx.createBiquadFilter();
    hydroFilter.type = 'lowpass';
    hydroFilter.frequency.value = 280;

    this.hydroGain = this.ctx.createGain();
    this.hydroGain.gain.value = 0.0;

    this.hydroOsc = this.ctx.createOscillator();
    this.hydroOsc.type = 'triangle';
    this.hydroOsc.frequency.value = 115;

    this.hydroOsc.connect(hydroFilter);
    hydroFilter.connect(this.hydroGain);
    this.hydroGain.connect(this.masterGain);
    this.hydroOsc.start();

    this.initialized = true;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.initialized && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.36, this.ctx.currentTime, 0.04);
    }
    return this.muted;
  }

  updateEngine(rpmFactor = 0, hydroLoad = 0) {
    if (!this.initialized) return;
    const now = this.ctx.currentTime;
    const r = Math.min(1, Math.max(0, rpmFactor));
    const h = Math.min(1, Math.max(0, hydroLoad));

    const targetFreq = 44 + r * 38;
    this.engineOsc.frequency.setTargetAtTime(targetFreq, now, 0.1);
    this.engineSubOsc.frequency.setTargetAtTime(targetFreq * 0.55, now, 0.1);

    // 動かしていない時は静かに、動かしている時だけ穏やかに厚みを出す
    this.engineGain.gain.setTargetAtTime(0.05 + r * 0.09, now, 0.1);
    this.rumbleGain.gain.setTargetAtTime(0.045 + r * 0.08, now, 0.1);

    this.hydroGain.gain.setTargetAtTime(h * 0.085, now, 0.06);
    this.hydroOsc.frequency.setTargetAtTime(110 + h * 65, now, 0.08);
  }

  playOutriggerSequence(isDeploying = true) {
    if (!this.initialized || this.muted) return;
    const now = this.ctx.currentTime;

    const motorOsc = this.ctx.createOscillator();
    const motorGain = this.ctx.createGain();
    motorOsc.type = 'triangle';
    motorOsc.frequency.setValueAtTime(isDeploying ? 140 : 210, now);
    motorOsc.frequency.linearRampToValueAtTime(isDeploying ? 210 : 130, now + 0.65);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 380;

    motorGain.gain.setValueAtTime(0.01, now);
    motorGain.gain.linearRampToValueAtTime(0.14, now + 0.1);
    motorGain.gain.setValueAtTime(0.14, now + 0.55);
    motorGain.gain.exponentialRampToValueAtTime(0.001, now + 0.78);

    motorOsc.connect(filter);
    filter.connect(motorGain);
    motorGain.connect(this.masterGain);
    motorOsc.start(now);
    motorOsc.stop(now + 0.8);

    this._playMetalClank(now + 0.72, isDeploying ? 0.36 : 0.24);

    const beepOsc = this.ctx.createOscillator();
    const beepGain = this.ctx.createGain();
    beepOsc.type = 'sine';
    beepOsc.frequency.value = isDeploying ? 960 : 720;
    beepGain.gain.setValueAtTime(0.001, now + 0.88);
    beepGain.gain.linearRampToValueAtTime(0.12, now + 0.9);
    beepGain.gain.exponentialRampToValueAtTime(0.001, now + 1.15);

    beepOsc.connect(beepGain);
    beepGain.connect(this.masterGain);
    beepOsc.start(now + 0.88);
    beepOsc.stop(now + 1.18);
  }

  playRiggingSound(attached = true) {
    if (!this.initialized || this.muted) return;
    const now = this.ctx.currentTime;
    this._playMetalClank(now, 0.28);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(attached ? 580 : 420, now + 0.04);
    osc.frequency.exponentialRampToValueAtTime(attached ? 860 : 290, now + 0.16);
    gain.gain.setValueAtTime(0.12, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now + 0.04);
    osc.stop(now + 0.2);
  }

  playImpact(strength = 0.5) {
    if (!this.initialized || this.muted) return;
    this._playMetalClank(this.ctx.currentTime, Math.min(0.55, Math.max(0.08, strength)));
  }

  playMissionClear() {
    if (!this.initialized || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [587.33, 739.99, 880.0, 1174.66];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.11;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.16, t + 0.02);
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
        if (this.muted) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.value = 1120;
        gain.gain.setValueAtTime(0.1, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.14);
      }, 360);
    } else if (!active && this.alarmInterval) {
      clearInterval(this.alarmInterval);
      this.alarmInterval = null;
    }
  }

  _playMetalClank(time, volume) {
    const bufferSize = Math.floor(this.ctx.sampleRate * 0.18);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (this.ctx.sampleRate * 0.035));
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 260;
    filter.Q.value = 1.6;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.18);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(time);
  }
}
