// 映画的なサウンド（すべてWeb Audioで合成。外部の音源ファイルは使わない）
// ・恐竜：重低音（サブベース）＋喉のうなり＋息のノイズを重ね、渓谷に響く残響。距離で音量と高音が減衰（ローパス）
// ・環境音：風・葉擦れ・虫・鳥・川・波・雨・洞窟の水滴を、場所／時間帯／天候で切り替え
// ・採掘：木＝乾いた打撃と木の鳴り、岩＝金属と石の鋭い衝撃と破片。足音は地面の材質ごと、装備のこすれ音
// ・UI：低いホログラムの起動音、柔らかい電子クリック、素材ごとのアイテム音、クラフト完了の電子チャイム
// ・体の危険：心音と耳鳴り（音がこもる）、スタミナ切れの荒い呼吸、極寒の歯の震え
import { G } from './state.js';

const rnd = (a, b) => a + Math.random() * (b - a);
export class Audio {
  constructor() { this.ctx = null; this.vol = G.settings.sound; this.last = {}; this.lp = { x: 0, y: 0, z: 0 }; }
  applySession() { try { if (navigator.audioSession) navigator.audioSession.type = G.settings.mix === false ? 'auto' : 'ambient'; } catch { } }
  init() {
    if (!this.visHook) { this.visHook = true; document.addEventListener('visibilitychange', () => { if (!this.ctx) return; if (document.hidden) this.ctx.suspend().catch(() => { }); else this.ctx.resume().catch(() => { }); });
      const wake = () => { if (this.ctx && this.ctx.state !== 'running' && !document.hidden) this.ctx.resume().catch(() => { }); }; addEventListener('pointerdown', wake, true); addEventListener('touchend', wake, true); addEventListener('keydown', wake, true); }
    this.applySession();
    if (this.ctx) return;
    try {
      const c = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.master = c.createGain(); this.master.gain.value = this.vol;
      const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.25;
      this.master.connect(comp); comp.connect(c.destination);
      // 効果音のバス（瀕死の時はここをこもらせる）・環境音・UI
      this.muffle = c.createBiquadFilter(); this.muffle.type = 'lowpass'; this.nyq = c.sampleRate / 2 - 60; this.muffle.frequency.value = this.nyq; this.muffle.connect(this.master);
      this.sfx = c.createGain(); this.sfx.connect(this.muffle); this.amb = c.createGain(); this.amb.gain.value = 0.9; this.amb.connect(this.muffle); this.ui = c.createGain(); this.ui.gain.value = 0.8; this.ui.connect(this.master); this.warnBus = c.createGain(); this.warnBus.gain.value = 1.15; this.warnBus.connect(this.master); // v12：威嚇音の優先バス（瀕死のこもりの影響を受けない）
      // 残響：屋外（短い）・渓谷（はっきりしたこだま）・洞窟（長く濃い）
      this.revOut = this.conv(this.ir(1.6, 2.8, [], 0.5)); this.revCanyon = this.conv(this.ir(3.2, 2.2, [0.28, 0.61, 0.97, 1.4], 0.8)); this.revCave = this.conv(this.ir(3.4, 1.6, [0.07, 0.13, 0.21], 1.2));
      // ノイズ素材
      const mk = (fn) => { const n = c.sampleRate * 2, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); fn(d, n); return b; };
      this.white = mk((d, n) => { for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; });
      this.pink = mk((d, n) => { let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898; d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + w * 0.5362) * 0.11; } });
      this.brown = mk((d, n) => { let l = 0; for (let i = 0; i < n; i++) { l = (l + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = l * 3.5; } });
      this.noiseBuf = this.white;
      this.ambient();
    } catch (e) { console.warn('audio', e); }
  }
  setVol(v) { this.vol = v; if (this.master) this.master.gain.value = v; }
  // インパルス応答を作る（減衰ノイズ＋こだまの反射）
  ir(len, decay, echoes, bright) {
    const c = this.ctx, n = Math.floor(c.sampleRate * len), b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let lp = 0;
      for (let i = 0; i < n; i++) { const t = i / c.sampleRate; const w = Math.random() * 2 - 1; lp += (w - lp) * Math.min(1, 0.15 * bright + t * 0.02); d[i] = lp * Math.pow(1 - t / len, decay) * 0.6; }
      for (const e of echoes) { const at = Math.floor((e + ch * 0.013) * c.sampleRate); for (let k = 0; k < 2400 && at + k < n; k++) d[at + k] += (Math.random() * 2 - 1) * Math.exp(-k / 500) * 0.55 * (1 - e / len); } }
    return b;
  }
  conv(buf) { const c = this.ctx, cv = c.createConvolver(); cv.buffer = buf; const g = c.createGain(); g.gain.value = 0.9; cv.connect(g); g.connect(this.sfx); return { in: cv, out: g }; }
  // ---- 部品 ----
  // 出口：3D（パンナー＋距離ローパス）か、そのまま。wet＝残響へ送る量
  out(node, o = {}) {
    const c = this.ctx; let n = node;
    if (o.pos) {
      const L = this.lp, d = Math.hypot(o.pos[0] - L.x, o.pos[1] - L.y, o.pos[2] - L.z), maxD = o.maxD || 100;
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.min(this.nyq, Math.max(500, 18000 * Math.pow(1 - Math.min(1, d / maxD), 2.2) + 400)); lp.Q.value = 0.5; n.connect(lp); n = lp; // 遠いほど高音が消える
      const p = c.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = o.ref || 4; p.maxDistance = maxD * 2; p.rolloffFactor = o.roll || 1.1;
      if (p.positionX) { p.positionX.value = o.pos[0]; p.positionY.value = o.pos[1]; p.positionZ.value = o.pos[2]; } else p.setPosition(o.pos[0], o.pos[1], o.pos[2]); n.connect(p); n = p;
    }
    const bus = o.bus || this.sfx; n.connect(bus);
    const wet = o.wet ?? 0.12; if (wet > 0) { const s = c.createGain(); s.gain.value = wet; n.connect(s); s.connect(o.rev === 'canyon' ? this.revCanyon.in : this.cave ? this.revCave.in : this.revOut.in); }
    return n;
  }
  env(g, t, a, peak, d, sus = 0.0001) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a); g.gain.exponentialRampToValueAtTime(Math.max(0.0001, sus), t + a + d); }
  osc(type, f, t, dur, v, o = {}, f2 = null, dest = null) {
    const c = this.ctx, s = c.createOscillator(), g = c.createGain(); s.type = type; s.frequency.setValueAtTime(f, t); if (f2) s.frequency.exponentialRampToValueAtTime(Math.max(1, f2), t + dur);
    this.env(g, t, o.a ?? 0.005, v, dur); s.connect(g); s.start(t); s.stop(t + dur + 0.05); if (dest) g.connect(dest); else this.out(g, o); return { s, g };
  }
  nz(buf, t, dur, v, ft, f, q, o = {}, f2 = null, dest = null) {
    const c = this.ctx, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(); s.buffer = buf; s.loop = true; s.playbackRate.value = o.rate || 1; fl.type = ft; fl.frequency.setValueAtTime(f, t); if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur); fl.Q.value = q ?? 0.7;
    this.env(g, t, o.a ?? 0.003, v, dur); s.connect(fl); fl.connect(g); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05); if (dest) g.connect(dest); else this.out(g, o); return g;
  }
  // 互換：昔の tone / noise
  tone(f, d, type = 'sine', v = 0.2, f2 = null, delay = 0) { if (!this.ctx) return; this.osc(type, f, this.ctx.currentTime + delay, d, v, { wet: 0.05 }, f2); }
  noise(d, v = 0.2, fType = 'highpass', freq = 1000, delay = 0) { if (!this.ctx) return; this.nz(this.white, this.ctx.currentTime + delay, d, v, fType, freq, 0.7, { wet: 0.05 }); }
  // 聞き手（カメラ）の位置と向き
  listen(p, f) {
    if (!this.ctx) return; const L = this.ctx.listener; this.lp = { x: p[0], y: p[1], z: p[2] };
    try { if (L.positionX) { L.positionX.value = p[0]; L.positionY.value = p[1]; L.positionZ.value = p[2]; L.forwardX.value = f[0]; L.forwardY.value = f[1]; L.forwardZ.value = f[2]; L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0; } else { L.setPosition(p[0], p[1], p[2]); L.setOrientation(f[0], f[1], f[2], 0, 1, 0); } } catch { }
  }
  play3d(k, x, y, z, v = 1, pitch = 1) {
    if (!this.ctx || !G.player) return; const L = this.lp, d = Math.hypot(x - L.x, y - L.y, z - L.z), maxD = k === 'roar' ? 260 : k === 'boom' ? 400 : k === 'warp' || k === 'tpcharge' || k === 'tpland' || k === 'tphum' ? 160 : k === 'tpvent' ? 110 : k === 'stomp' ? 140 : k === 'flap' ? 120 : k === 'turret' ? 140 : 90; if (d > maxD) return;
    this.play(k, v, pitch, { pos: [x, y, z], maxD, d });
  }
  // ===== v12：威嚇の音（種ごと・優先バス・はっきりした3D定位）と、環境音を一時的に下げるダッキング =====
  duck(sec, lvl = 0.3) { if (!this.ctx || !this.amb) return; const t = this.ctx.currentTime, g = this.amb.gain; try { g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.setTargetAtTime(0.9 * lvl, t, 0.06); g.setTargetAtTime(0.9, t + sec, 0.5); } catch { } }
  warnSnd(k, x, y, z, sz = 1, pitch = 1) {
    if (!this.ctx || !this.lp) return; const L = this.lp, d = Math.hypot(x - L.x, y - L.y, z - L.z), maxD = k === 'roar' ? 280 : 160; if (d > maxD) return;
    const t = this.ctx.currentTime + 0.005, P = { pos: [x, y, z], maxD, d, bus: this.warnBus, ref: 6 + Math.min(6, sz * 2) }, v = 1.2;
    switch (k) {
      case 'roar': this.roar(t, v * 1.1, pitch, P); break;
      case 'crouch': this.growl(t, v, pitch, P); break;
      case 'frill': this.rattle(t, v, P); break;
      case 'stomp': this.snort(t, v, pitch, P); break;
      case 'screech': this.screech(t, v, pitch, P); break;
      case 'jaw': this.thrum(t, v, pitch, P); break;
      case 'hiss': this.hiss(t, v, P); break;
    }
  }
  growl(t, v, pitch, P) { // 低くうなり、歯をむき出す（喉のゴロゴロ＋歯の間を抜ける息）
    const c = this.ctx, dur = 1.35, mix = c.createGain(); this.out(mix, { ...P, wet: 0.18 });
    const s = c.createOscillator(); s.type = 'sawtooth'; s.frequency.setValueAtTime(70 * pitch, t); s.frequency.linearRampToValueAtTime(98 * pitch, t + dur * 0.7); s.frequency.linearRampToValueAtTime(82 * pitch, t + dur);
    const am = c.createOscillator(), amg = c.createGain(), tr = c.createGain(); am.frequency.value = 16 + 6 * pitch; amg.gain.value = 0.5; am.connect(amg); amg.connect(tr.gain); tr.gain.value = 0.5;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 720 * pitch; f.Q.value = 1.6; const g = c.createGain(); this.env(g, t, 0.25, 0.75 * v, dur);
    s.connect(tr); tr.connect(f); f.connect(g); g.connect(mix); s.start(t); s.stop(t + dur + 0.1); am.start(t); am.stop(t + dur + 0.1);
    this.nz(this.pink, t + 0.1, dur * 0.9, 0.2 * v, 'bandpass', 1400 * pitch, 2, { a: 0.3 }, 2300 * pitch, mix);
    this.nz(this.brown, t, dur, 0.32 * v, 'lowpass', 260, 0.7, { a: 0.2 }, null, mix);
  }
  rattle(t, v, P) { // 襟巻きを震わせるカタカタ音＋ホゥ、ホゥという鳴き声
    const o = { ...P, wet: 0.22 };
    for (let i = 0; i < 16; i++) this.nz(this.white, t + i * 0.045, 0.03, 0.24 * v, 'bandpass', 3000 + (i % 3) * 500, 3, o);
    this.osc('sine', 540, t + 0.75, 0.35, 0.32 * v, { ...o, a: 0.04 }, 380); this.osc('sine', 540, t + 1.15, 0.4, 0.3 * v, { ...o, a: 0.04 }, 340);
    this.nz(this.white, t + 0.7, 0.8, 0.15 * v, 'highpass', 3500, 0.7, { ...o, a: 0.1 });
  }
  snort(t, v, pitch, P) { // 鼻を鳴らして低くうなる（足踏みの音は前足が地面を打つたびに鳴る）
    const o = { ...P, wet: 0.15 };
    this.nz(this.pink, t, 0.35, 0.75 * v, 'bandpass', 520 * pitch, 1.2, { ...o, a: 0.02 }, 260 * pitch); this.nz(this.pink, t + 0.45, 0.28, 0.55 * v, 'bandpass', 600 * pitch, 1.2, { ...o, a: 0.02 }, 300 * pitch);
    this.osc('sawtooth', 88 * pitch, t + 0.05, 0.6, 0.2 * v, { ...o, a: 0.08 }, 66 * pitch); this.osc('sine', 44 * pitch, t + 0.05, 0.7, 0.45 * v, { ...o, a: 0.1 }, 36 * pitch);
  }
  screech(t, v, pitch, P) { // 翼竜・鳥の甲高い金切り声
    const o = { ...P, wet: 0.3, rev: 'canyon' }, f = 900 * pitch;
    this.osc('sawtooth', f, t, 0.9, 0.22 * v, { ...o, a: 0.03 }, f * 1.5); this.osc('square', f * 2.02, t + 0.05, 0.7, 0.05 * v, { ...o, a: 0.05 }, f * 2.8);
    this.nz(this.white, t, 0.9, 0.22 * v, 'bandpass', 2600 * pitch, 2, { ...o, a: 0.05 }, 3400 * pitch);
  }
  thrum(t, v, pitch, P) { // 水中：腹に響く低い脈動と泡
    const o = { ...P, wet: 0.35 };
    for (let i = 0; i < 3; i++) this.osc('sine', 48 * pitch, t + i * 0.32, 0.28, 0.75 * v, { ...o, a: 0.02 }, 34 * pitch);
    this.nz(this.brown, t, 1.0, 0.38 * v, 'lowpass', 300, 0.8, { ...o, a: 0.2 });
    for (let i = 0; i < 5; i++) { const f = rnd(300, 700); this.osc('sine', f, t + rnd(0, 0.9), 0.08, 0.07 * v, { ...o, a: 0.005 }, f * 1.8); }
  }
  hiss(t, v, P) { // クモ・サソリなど：シューッという威嚇音と牙を鳴らす音
    const o = { ...P, wet: 0.15 };
    this.nz(this.white, t, 1.2, 0.48 * v, 'highpass', 2800, 0.8, { ...o, a: 0.12 }, 4200);
    for (let i = 0; i < 10; i++) this.nz(this.white, t + 0.15 + i * 0.07, 0.03, 0.22 * v, 'bandpass', 4500, 4, o);
  }
  // ---- 効果音 ----
  play(k, v = 1, pitch = 1, o = {}) {
    if (!this.ctx) return; const now = performance.now(); if (this.last[k] && now - this.last[k] < 35 && !o.pos) return; this.last[k] = now;
    const c = this.ctx, t = c.currentTime + 0.005, P = o.pos ? o : {}, W = this.white, PK = this.pink, BR = this.brown;
    switch (k) {
      case 'roar': this.roar(t, v, pitch, P); break;
      case 'stomp': { // 地面が揺れる鈍い衝撃＋砂利・落ち葉がつぶれる音
        const big = 1 / Math.max(0.4, pitch);
        this.osc('sine', 52 * pitch, t, 0.42, 0.55 * v, { ...P, wet: 0.25, rev: 'canyon', ref: 8 }, 24 * pitch);
        this.nz(BR, t, 0.3, 0.5 * v * big, 'lowpass', 180, 0.9, { ...P, wet: 0.2, ref: 8 });
        for (let i = 0; i < 6; i++) this.nz(W, t + 0.02 + i * rnd(0.01, 0.035), 0.04, 0.09 * v, 'bandpass', rnd(1800, 3800), 1.2, { ...P, wet: 0.05, ref: 6 });
        break; }
      case 'breath': // 鼻息の荒い呼吸（吸って吐く）
        this.nz(PK, t, 0.7 * (1 / pitch), 0.4 * v, 'bandpass', 380 * pitch, 0.9, { ...P, a: 0.35, wet: 0.08 }, 620 * pitch);
        this.nz(PK, t + 0.85 / pitch, 0.9 / pitch, 0.55 * v, 'bandpass', 700 * pitch, 0.8, { ...P, a: 0.05, wet: 0.08 }, 260 * pitch); break;
      case 'heavyhit': this.osc('sine', 62, t, 0.45, 0.95 * v, { bus: this.master, wet: 0.2, a: 0.004 }, 28); this.nz(BR, t, 0.4, 0.85 * v, 'lowpass', 420, 0.8, { bus: this.master, wet: 0.15 }); this.nz(W, t, 0.08, 0.45 * v, 'bandpass', 1700, 1, { bus: this.master, wet: 0.1 }); break; // v12：大型の一撃の重い衝撃
      case 'flame': this.nz(BR, t, 0.5, 0.6 * v, 'bandpass', 500 * pitch, 0.8, { ...P, wet: 0.15, a: 0.05 }, 300 * pitch); this.nz(PK, t, 0.45, 0.3 * v, 'bandpass', 1400 * pitch, 0.7, { ...P, wet: 0.1, a: 0.05 }, 900 * pitch); break; // v12.1：ブレスの噴射音
      case 'chomp': for (let i = 0; i < 3; i++) this.nz(BR, t + i * 0.09, 0.08, 0.32 * v, 'lowpass', 700 * pitch, 1, { ...P, wet: 0.05 }); this.nz(PK, t + 0.05, 0.25, 0.16 * v, 'bandpass', 900 * pitch, 1.2, { ...P, wet: 0.05, a: 0.05 }, 400 * pitch); break; // 食事の咀嚼
      case 'swoosh': this.nz(PK, t, 0.35, 0.7 * v, 'bandpass', 300, 1.4, { ...P, a: 0.08, wet: 0.05 }, 1600); break; // 巨大な尾が空気を切る
      // v9：羽ばたき（打ち下ろしの「バサッ！」：低い風圧のかたまり＋布がはためく音）。pitch が低いほど大きな翼で重い
      case 'flap': { const big = 1 / Math.max(0.35, pitch);
        this.nz(BR, t, 0.32 * big, 0.75 * v, 'lowpass', 160 * pitch, 0.8, { ...P, a: 0.02, wet: 0.08 }, 520 * pitch);
        this.nz(PK, t + 0.01, 0.22 * big, 0.45 * v, 'bandpass', 420 * pitch, 0.9, { ...P, a: 0.03, wet: 0.05 }, 1500 * pitch);
        this.osc('sine', 58 * pitch, t, 0.18 * big, 0.28 * v * Math.min(1.6, big), { ...P, wet: 0.04 }, 34 * pitch); break; }
      // 急降下の風切り音（ゴォォッ）
      case 'divewind': this.nz(PK, t, 0.75, 0.42 * v, 'bandpass', 700 * pitch, 0.7, { a: 0.18, wet: 0.03 }, 1300 * pitch); this.nz(W, t, 0.7, 0.12 * v, 'highpass', 3200, 0.5, { a: 0.2, wet: 0 }); break;
      case 'rustle': for (let i = 0; i < 4; i++) this.nz(PK, t + i * rnd(0.03, 0.07), 0.09, 0.4 * v, 'bandpass', rnd(2500, 5000), 0.6, { ...P, wet: 0.03 }); break;
      case 'swing': this.nz(PK, t, 0.18, 0.16 * v, 'bandpass', 600, 1.2, { a: 0.05, wet: 0.02 }, 2400); break;
      case 'chop': this.chop(t, v); break;
      case 'mine': this.mine(t, v); break;
      case 'hit': // 肉を打つ鈍い音
        this.osc('sine', 120, t, 0.14, 0.4 * v, { ...P, wet: 0.08 }, 55); this.nz(BR, t, 0.12, 0.45 * v, 'lowpass', 900, 0.7, { ...P, wet: 0.06 }); this.nz(W, t, 0.05, 0.12 * v, 'bandpass', 1500, 1, { ...P, wet: 0.03 }); break;
      case 'splat': this.nz(PK, t, 0.16, 0.35 * v, 'lowpass', 1100, 1, { ...P, wet: 0.05 }, 300); this.osc('sine', 90, t, 0.1, 0.2 * v, { ...P, wet: 0.04 }, 50); break;
      case 'hurt': this.osc('sine', 85, t, 0.18, 0.5 * v, { wet: 0.05 }, 45); this.nz(BR, t, 0.2, 0.4 * v, 'lowpass', 500, 0.8, { wet: 0.05 }); this.nz(PK, t + 0.02, 0.25, 0.18 * v, 'bandpass', 900, 3, { wet: 0.05, a: 0.03 }, 500); break;
      case 'eat': for (let i = 0; i < 4; i++) this.nz(PK, t + i * 0.11, 0.07, 0.2, 'bandpass', rnd(700, 1400), 1.5, { wet: 0.02 }); break;
      case 'drink': for (let i = 0; i < 5; i++) this.osc('sine', rnd(380, 600), t + i * 0.09, 0.07, 0.12, { wet: 0.04, a: 0.01 }, rnd(700, 950)); break;
      case 'whistle': this.osc('sine', 1700, t, 0.16, 0.16 * v, { wet: 0.25, rev: 'canyon', a: 0.02 }, 2300); this.osc('sine', 2300, t + 0.19, 0.28, 0.14 * v, { wet: 0.25, rev: 'canyon', a: 0.02 }, 1800); break;
      case 'thunder': { this.nz(BR, t, 3.2, 0.9 * v, 'lowpass', 160, 0.7, { wet: 0.6, rev: 'canyon', a: 0.02 }); this.nz(W, t + 0.03, 0.5, 0.35 * v, 'lowpass', 1400, 0.7, { wet: 0.5, rev: 'canyon' }, 300); this.osc('sine', 40, t, 2.2, 0.4 * v, { wet: 0.3, rev: 'canyon', a: 0.05 }, 26); break; }
      case 'gun': this.nz(W, t, 0.35, 0.8, 'lowpass', 3500, 0.6, { wet: 0.5, rev: 'canyon' }, 400); this.osc('sine', 70, t, 0.25, 0.6, { wet: 0.3, rev: 'canyon' }, 35); break;
      // v11：爆発・ショットガン・TEKライフル・口笛（遠くの恐竜を呼ぶ）
      case 'boom': { this.nz(BR, t, 2.6, 1.0 * v, 'lowpass', 220, 0.7, { ...P, wet: 0.6, rev: 'canyon', a: 0.005 }); this.nz(W, t, 0.45, 0.8 * v, 'lowpass', 2600, 0.7, { ...P, wet: 0.5, rev: 'canyon' }, 300); this.osc('sine', 48, t, 1.6, 0.7 * v, { ...P, wet: 0.3, rev: 'canyon', a: 0.01 }, 24); for (let i = 0; i < 6; i++) this.nz(PK, t + 0.2 + i * rnd(0.05, 0.15), 0.12, 0.12 * v, 'bandpass', rnd(900, 2400), 2, { ...P, wet: 0.2 }); break; }
      case 'shotgun': this.nz(W, t, 0.5, 0.95, 'lowpass', 2600, 0.6, { ...P, wet: 0.55, rev: 'canyon' }, 300); this.osc('sine', 60, t, 0.35, 0.75, { ...P, wet: 0.3, rev: 'canyon' }, 30); this.metal(t + 0.35, 0.1, 1400); this.metal(t + 0.5, 0.1, 1100); break;
      case 'tek': this.osc('sawtooth', 1800, t, 0.18, 0.18 * v, { ...P, wet: 0.3, rev: 'canyon', a: 0.003 }, 300); this.osc('sine', 3200, t, 0.12, 0.12 * v, { ...P, wet: 0.2 }, 900); this.nz(W, t, 0.12, 0.2 * v, 'highpass', 3000, 0.7, { ...P, wet: 0.2 }); break;
      case 'turret': this.nz(W, t, 0.18, 0.45 * v, 'lowpass', 4200, 0.6, { ...P, wet: 0.35, rev: 'canyon' }, 600); this.osc('sine', 90, t, 0.1, 0.35 * v, { ...P, wet: 0.2 }, 45); break;
      case 'whistle2': { const f0 = 1500 * pitch; this.osc('sine', f0, t, 0.14, 0.2 * v, { wet: 0.3, rev: 'canyon', a: 0.015 }, f0 * 1.45); this.osc('sine', f0 * 1.45, t + 0.16, 0.12, 0.18 * v, { wet: 0.3, rev: 'canyon', a: 0.01 }, f0 * 1.1); this.osc('sine', f0 * 1.2, t + 0.3, 0.32, 0.2 * v, { wet: 0.35, rev: 'canyon', a: 0.01 }, f0 * 1.6); break; }
      case 'beep': this.osc('square', 1900, t, 0.06, 0.08 * v, { ...P, wet: 0.05 }); break;
      // v11：テレポート（上がっていく光の音＋低いうなり＋空間がゆがむ音）
      case 'warp': { this.osc('sine', 180 * pitch, t, 1.1, 0.28 * v, { ...P, wet: 0.5, rev: 'canyon', a: 0.05 }, 1400 * pitch); this.osc('sawtooth', 90 * pitch, t, 0.9, 0.08 * v, { ...P, wet: 0.4, rev: 'canyon', a: 0.1 }, 45); this.nz(W, t, 1.0, 0.18 * v, 'bandpass', 2400, 1.5, { ...P, wet: 0.5, rev: 'canyon', a: 0.3 }, 6000); for (let i = 0; i < 5; i++) this.osc('sine', rnd(1800, 3200) * pitch, t + 0.15 + i * 0.12, 0.25, 0.05 * v, { ...P, wet: 0.5, rev: 'canyon', a: 0.01 }); break; }
      // v11.3：転送の充電（5秒かけて低いうなりが高く強くなる）・着地・排熱
      case 'tpcharge': { this.osc('sawtooth', 42, t, 5.1, 0.13 * v, { ...P, wet: 0.35, rev: 'canyon', a: 4.7 }, 150); this.osc('sine', 84, t, 5.1, 0.22 * v, { ...P, wet: 0.3, rev: 'canyon', a: 4.6 }, 330); this.osc('sine', 330, t + 1.5, 3.6, 0.05 * v, { ...P, wet: 0.4, rev: 'canyon', a: 3.3 }, 1500); this.nz(PK, t, 5.1, 0.12 * v, 'bandpass', 300, 2, { ...P, wet: 0.35, rev: 'canyon', a: 4.8 }, 3800); for (let i = 0; i < 5; i++) this.osc('sine', 900 + i * 240, t + i, 0.12, 0.04 * v, { ...P, wet: 0.3, a: 0.005 }); break; }
      case 'netgun': { this.nz(BR, t, 0.25, 0.5 * v, 'lowpass', 600, 1, { ...P, wet: 0.2 }); this.osc('sine', 140, t, 0.22, 0.3 * v, { ...P, a: 0.003 }, 55); this.nz(W, t + 0.02, 0.5, 0.18 * v, 'bandpass', 900, 0.8, { ...P, wet: 0.2, a: 0.02 }, 400); break; } // v11.9：ネットガン（ドンッ＋風切り）
      case 'nethit': { for (let i = 0; i < 5; i++) this.nz(W, t + i * 0.03, 0.12, 0.22 * v, 'bandpass', 1800 - i * 200, 2, { ...P, wet: 0.15, a: 0.003 }); this.osc('triangle', 220, t, 0.25, 0.12 * v, { ...P, a: 0.005 }, 90); break; }
      case 'netbreak': { for (let i = 0; i < 4; i++) this.nz(W, t + i * 0.05, 0.08, 0.25 * v, 'highpass', 2500, 1, { ...P, a: 0.002 }); break; }
      case 'tphum': { this.osc('sine', 62, t, 4.2, 0.12 * v, { ...P, wet: 0.35, rev: 'canyon', a: 0.8 }); this.osc('triangle', 124, t, 4.2, 0.04 * v, { ...P, wet: 0.4, rev: 'canyon', a: 1 }, 130); this.nz(PK, t, 4.2, 0.03 * v, 'bandpass', 500, 3, { ...P, wet: 0.4, rev: 'canyon', a: 1.2 }); break; } // v11.6：転送を待っている間の低いうなり
      case 'tpland': { this.osc('sine', 260, t, 0.55, 0.35 * v, { ...P, wet: 0.4, rev: 'canyon', a: 0.005 }, 55); this.nz(BR, t, 0.4, 0.4 * v, 'lowpass', 300, 0.8, { ...P, wet: 0.3 }); this.osc('sine', 1400, t + 0.05, 0.9, 0.07 * v, { ...P, wet: 0.6, rev: 'canyon', a: 0.02 }, 2600); this.nz(W, t, 0.8, 0.12 * v, 'bandpass', 5000, 1.5, { ...P, wet: 0.5, rev: 'canyon', a: 0.01 }, 1800); break; }
      case 'tpvent': { this.nz(W, t, 2.6, 0.3 * v, 'highpass', 2600, 0.7, { ...P, wet: 0.25, a: 0.03 }, 900); this.nz(PK, t, 1.6, 0.2 * v, 'bandpass', 700, 1, { ...P, wet: 0.2, a: 0.05 }); this.osc('sine', 110, t, 1.2, 0.12 * v, { ...P, wet: 0.2 }, 60); break; }
      // v11：作業台・炉の作業音
      case 'anvil': this.metal(t, 0.35 * v, rnd(1700, 2100)); this.nz(PK, t, 0.05, 0.25 * v, 'bandpass', 3200, 2, { ...P, wet: 0.2 }); this.osc('sine', 180, t, 0.08, 0.2 * v, { ...P, wet: 0.1 }, 90); break;
      case 'furnace': this.nz(BR, t, 2.4, 0.22 * v, 'lowpass', 320, 0.7, { ...P, wet: 0.15, a: 0.5 }); this.nz(W, t + 0.2, 1.6, 0.06 * v, 'bandpass', 900, 1, { ...P, wet: 0.1, a: 0.4 }); for (let i = 0; i < 3; i++) this.nz(PK, t + rnd(0, 1.8), 0.03, 0.08 * v, 'highpass', 2500, 0.7, { ...P, wet: 0.1 }); break;
      case 'sizzle': this.nz(W, t, 2.2, 0.08 * v, 'highpass', 4200, 0.6, { ...P, wet: 0.1, a: 0.3 }); for (let i = 0; i < 5; i++) this.nz(PK, t + rnd(0, 2), 0.02, 0.05 * v, 'highpass', 5000, 0.7, { ...P, wet: 0.05 }); break;
      case 'hum': this.osc('sawtooth', 60, t, 1.5, 0.035 * v, { ...P, wet: 0.05, a: 0.3 }); this.osc('sine', 120, t, 1.5, 0.05 * v, { ...P, wet: 0.05, a: 0.3 }); this.osc('sine', 240, t, 1.5, 0.02 * v, { ...P, wet: 0.05, a: 0.3 }); break;
      case 'bubble': for (let i = 0; i < 6; i++) { const f = rnd(500, 1100); this.osc('sine', f, t + i * rnd(0.12, 0.25), 0.07, 0.05 * v, { ...P, wet: 0.1, a: 0.005 }, f * 1.8); } break;
      case 'grind': this.nz(BR, t, 0.9, 0.12 * v, 'bandpass', 700, 1.2, { ...P, wet: 0.1, a: 0.15 }); this.nz(PK, t + 0.4, 0.5, 0.07 * v, 'bandpass', 1500, 1.5, { ...P, wet: 0.1, a: 0.1 }); break;
      case 'bow': this.osc('triangle', 220, t, 0.12, 0.18, { wet: 0.04 }, 120); this.nz(PK, t, 0.2, 0.12, 'bandpass', 1500, 1, { wet: 0.03, a: 0.01 }, 600); break;
      case 'reload': this.metal(t, 0.12, 2200); this.metal(t + 0.13, 0.1, 1700); break;
      case 'door': this.nz(PK, t, 0.35, 0.18, 'bandpass', 300, 4, { wet: 0.08, a: 0.05 }, 220); this.chopCore(t + 0.32, 0.3); break;
      case 'break': for (let i = 0; i < 8; i++) this.nz(W, t + i * rnd(0.01, 0.05), 0.08, 0.2, 'bandpass', rnd(600, 2500), 1, { wet: 0.08 }); this.nz(BR, t, 0.4, 0.4, 'lowpass', 400, 0.7, { wet: 0.12 }); break;
      case 'build': this.chopCore(t, 0.6); this.nz(BR, t, 0.2, 0.3, 'lowpass', 300, 0.7, { wet: 0.08 }); break;
      case 'equip': this.item(t, 'cloth', 1); break;
      case 'pickup': this.item(t, o.mat || 'cloth', 0.8); break;
      case 'foot': this.foot(t, o.surf || 'grass', v, o.run); break;
      case 'gear': this.gear(t, o.kind || 'leather', v); break;
      // UI：低いホログラム音・柔らかい電子クリック
      case 'uiOpen': this.osc('sine', 110, t, 0.35, 0.16, { bus: this.ui, wet: 0, a: 0.03 }, 220); this.nz(PK, t, 0.3, 0.06, 'bandpass', 900, 0.8, { bus: this.ui, wet: 0, a: 0.06 }, 3500); this.osc('sine', 1760, t + 0.08, 0.25, 0.03, { bus: this.ui, wet: 0, a: 0.05 }, 2200); break;
      case 'uiClose': this.osc('sine', 230, t, 0.25, 0.12, { bus: this.ui, wet: 0, a: 0.01 }, 100); this.nz(PK, t, 0.2, 0.04, 'bandpass', 2500, 0.8, { bus: this.ui, wet: 0 }, 700); break;
      case 'uiPick': this.osc('sine', 660, t, 0.07, 0.09 * v, { bus: this.ui, wet: 0, a: 0.004 }, 990); this.osc('triangle', 1320, t + 0.03, 0.06, 0.04 * v, { bus: this.ui, wet: 0, a: 0.004 }, 1760); this.nz(W, t, 0.03, 0.03 * v, 'bandpass', 2500, 1, { bus: this.ui, wet: 0 }); break; // v12.2：つかむ
      case 'uiTick': this.osc('sine', 1900, t, 0.025, 0.035 * v, { bus: this.ui, wet: 0, a: 0.002 }, 1700); break; // マスの上を通る
      case 'uiDrop': this.osc('sine', 880, t, 0.06, 0.08 * v, { bus: this.ui, wet: 0, a: 0.003 }, 700); this.osc('sine', 1175, t + 0.06, 0.09, 0.07 * v, { bus: this.ui, wet: 0, a: 0.003 }); this.nz(PK, t, 0.05, 0.05 * v, 'lowpass', 1800, 0.7, { bus: this.ui, wet: 0 }); break; // 置いた
      case 'uiBack': this.osc('sine', 700, t, 0.09, 0.06 * v, { bus: this.ui, wet: 0, a: 0.003 }, 420); break; // 元へ戻る
      case 'click': case 'tab': this.osc('sine', 1250, t, 0.035, 0.08, { bus: this.ui, wet: 0, a: 0.002 }, 900); this.nz(W, t, 0.015, 0.03, 'lowpass', 3000, 0.7, { bus: this.ui, wet: 0 }); break;
      case 'item': this.item(t, o.mat || 'cloth', v); break;
      case 'craft': [1318.5, 1975.5, 2637].forEach((f, i) => this.osc('sine', f, t + i * 0.07, 0.5, 0.07, { bus: this.ui, wet: 0, a: 0.01 })); this.osc('triangle', 659, t, 0.4, 0.05, { bus: this.ui, wet: 0, a: 0.02 }); break;
      case 'level': [523.3, 659.3, 784, 1046.5, 1318.5].forEach((f, i) => { this.osc('sine', f, t + i * 0.09, 0.9, 0.08, { bus: this.ui, wet: 0, a: 0.02 }); this.osc('triangle', f / 2, t + i * 0.09, 0.9, 0.03, { bus: this.ui, wet: 0, a: 0.05 }); }); break;
      case 'unlock': // 設計図の習得：控えめな電子チャイム＋光がはじけるきらめき
        [1046.5, 1568, 2093, 3136].forEach((f, i) => this.osc('sine', f, t + i * 0.05, 0.7 - i * 0.1, 0.06, { bus: this.ui, wet: 0, a: 0.006 }));
        this.nz(PK, t, 0.45, 0.05, 'bandpass', 2500, 0.8, { bus: this.ui, wet: 0, a: 0.02 }, 9000); this.osc('sine', 220, t, 0.35, 0.08, { bus: this.ui, wet: 0, a: 0.02 }, 440); break;
      case 'tame': [392, 493.9, 587.3, 784].forEach((f, i) => this.osc('sine', f, t + i * 0.12, 1.2, 0.08, { bus: this.ui, wet: 0, a: 0.04 })); break;
      case 'heart': this.osc('sine', 62, t, 0.16, 0.6 * v, { bus: this.master, wet: 0, a: 0.01 }, 40); this.osc('sine', 55, t + 0.2, 0.2, 0.42 * v, { bus: this.master, wet: 0, a: 0.01 }, 36); break;
      case 'pant': this.nz(PK, t, 0.32, 0.12 * v, 'bandpass', 900, 1.1, { bus: this.master, wet: 0, a: 0.12 }, 1500); this.nz(PK, t + 0.38, 0.4, 0.16 * v, 'bandpass', 1300, 1, { bus: this.master, wet: 0, a: 0.03 }, 600); break;
      case 'chatter': for (let i = 0; i < 9; i++) this.nz(W, t + i * rnd(0.055, 0.075), 0.012, 0.1 * v, 'bandpass', rnd(2800, 4200), 3, { bus: this.master, wet: 0 }); break;
      case 'drip': this.osc('sine', rnd(900, 1500), t, 0.12, 0.2 * v, { ...P, wet: 0.9, a: 0.001 }, rnd(400, 700)); break;
      // v12.5：洞窟の音（ピックで岩をかく・むせる・つららのひび割れと砕ける音・洞窟を抜ける風・遠い地響き・溶岩の泡）
      case 'pick': this.osc('triangle', rnd(2400, 3200) * pitch, t, 0.07, 0.16 * v, { ...P, wet: 0.4, a: 0.001 }, 1800); this.nz(W, t, 0.09, 0.12 * v, 'bandpass', 2600, 1.5, { ...P, wet: 0.3 }); break;
      case 'cough': for (let i = 0; i < 2; i++) this.nz(PK, t + i * 0.24, 0.16, 0.42 * v, 'bandpass', rnd(500, 700), 1.1, { a: 0.01, wet: 0.2 }, 300); break;
      case 'icecrack': for (let i = 0; i < 7; i++) this.nz(W, t + i * rnd(0.04, 0.11), 0.03, 0.2 * v, 'highpass', rnd(2500, 5000), 0.8, { ...P, wet: 0.6 }); this.osc('sine', 1900, t, 0.25, 0.05 * v, { ...P, wet: 0.7 }, 900); break;
      case 'iceshatter': this.nz(W, t, 0.5, 0.55 * v, 'highpass', 2600, 0.7, { ...P, wet: 0.5 }, 6000); for (let i = 0; i < 6; i++) this.osc('sine', rnd(2500, 5200), t + rnd(0, 0.25), 0.18, 0.07 * v, { ...P, wet: 0.6, a: 0.001 }); this.osc('sine', 90, t, 0.3, 0.3 * v, { ...P, wet: 0.3 }, 45); break;
      case 'cavewind': this.nz(PK, t, 3.2, 0.22 * v, 'bandpass', rnd(260, 520), 3, { ...P, a: 1.2, wet: 0.95 }, rnd(300, 700)); break;
      case 'rumble': this.nz(BR, t, 2.6, 0.5 * v, 'lowpass', 120, 0.8, { ...P, a: 0.4, wet: 0.9 }, 60); for (let i = 0; i < 5; i++) this.nz(W, t + rnd(0.3, 2), 0.05, 0.05 * v, 'bandpass', rnd(1500, 3000), 1.2, { ...P, wet: 0.9 }); break;
      case 'lavabub': this.osc('sine', rnd(80, 160), t, 0.18, 0.22 * v, { ...P, wet: 0.4, a: 0.01 }, rnd(200, 320)); this.nz(BR, t, 0.25, 0.18 * v, 'lowpass', 400, 1, { ...P, wet: 0.3 }); break;
      case 'bird': this.bird(t, v, P); break;
    }
  }
  // 恐竜の咆哮：サブベース＋喉の振動（声帯の倍音を口腔のフォルマントで整形し、ゴロゴロと震わせる）＋息
  roar(t, v, pitch, P) {
    const c = this.ctx, big = Math.min(2.4, 1 / Math.max(0.35, pitch)), dur = (0.9 + big * 0.45) * rnd(0.9, 1.15), f0 = 95 * pitch * rnd(0.9, 1.1), o = { ...P, wet: 0.35 + big * 0.12, rev: 'canyon', ref: 6 + big * 4 };
    const mix = c.createGain(); mix.gain.value = 1; this.out(mix, o);
    // 喉のうなり
    const s = c.createOscillator(), s2 = c.createOscillator(); s.type = 'sawtooth'; s2.type = 'sawtooth'; s.frequency.setValueAtTime(f0 * 0.8, t); s.frequency.linearRampToValueAtTime(f0 * 1.15, t + dur * 0.3); s.frequency.exponentialRampToValueAtTime(f0 * 0.6, t + dur); s2.frequency.setValueAtTime(f0 * 0.803, t); s2.frequency.exponentialRampToValueAtTime(f0 * 0.61, t + dur);
    const am = c.createOscillator(), amg = c.createGain(), trem = c.createGain(); am.frequency.value = 24 + 18 * pitch; amg.gain.value = 0.45; am.connect(amg); amg.connect(trem.gain); trem.gain.value = 0.55; // ゴロゴロとした震え
    const fA = c.createBiquadFilter(), fB = c.createBiquadFilter(), g = c.createGain(); fA.type = 'bandpass'; fA.frequency.setValueAtTime(380 * pitch, t); fA.frequency.linearRampToValueAtTime(640 * pitch, t + dur * 0.35); fA.frequency.linearRampToValueAtTime(330 * pitch, t + dur); fA.Q.value = 2.2;
    fB.type = 'bandpass'; fB.frequency.value = 1150 * pitch; fB.Q.value = 3; this.env(g, t, 0.12, 0.55 * v, dur, 0.0001);
    s.connect(trem); s2.connect(trem); trem.connect(fA); trem.connect(fB); const fbG = c.createGain(); fbG.gain.value = 0.35; fB.connect(fbG); fA.connect(g); fbG.connect(g); g.connect(mix);
    for (const x of [s, s2, am]) { x.start(t); x.stop(t + dur + 0.1); }
    // 腹の底に響くサブベース
    this.osc('sine', 38 + 12 * pitch, t, dur * 1.05, 0.5 * v * Math.min(1.4, big), { a: 0.15 }, 28 + 6 * pitch, mix);
    this.osc('triangle', f0 * 0.5, t, dur, 0.22 * v * big, { a: 0.12 }, f0 * 0.32, mix);
    // 息のノイズ（喉の奥）
    this.nz(this.brown, t, dur, 0.4 * v, 'bandpass', 500 * pitch, 0.7, { a: 0.1 }, 260 * pitch, mix);
    this.nz(this.pink, t + 0.05, dur * 0.8, 0.12 * v, 'bandpass', 1800 * pitch, 1.5, { a: 0.15 }, 900 * pitch, mix);
  }
  chopCore(t, v) { // 硬い幹に刃が食い込む乾いた打撃
    this.osc('triangle', 210, t, 0.08, 0.35 * v, { wet: 0.12 }, 120); this.nz(this.white, t, 0.03, 0.3 * v, 'highpass', 2400, 0.7, { wet: 0.08 });
    this.nz(this.pink, t, 0.18, 0.28 * v, 'bandpass', 430, 7, { wet: 0.15 }); // 木の鳴り
  }
  chop(t, v) { this.chopCore(t, v); for (let i = 0; i < 3; i++) this.nz(this.white, t + 0.03 + i * rnd(0.02, 0.05), 0.03, 0.08 * v, 'bandpass', rnd(1500, 3000), 1.4, { wet: 0.05 }); }
  metal(t, v, f) { for (const [k, a] of [[1, 1], [2.76, 0.5], [5.4, 0.25]]) this.osc('sine', f * k, t, 0.18 / Math.sqrt(k), v * a * 0.25, { wet: 0.12, a: 0.001 }); }
  mine(t, v) { // 金属と石が擦れる鋭い衝撃＋石が割れる音＋破片が散る音
    this.metal(t, v, rnd(2300, 3100)); this.nz(this.white, t, 0.06, 0.4 * v, 'bandpass', 1900, 0.9, { wet: 0.12 });
    this.nz(this.brown, t, 0.12, 0.35 * v, 'lowpass', 700, 0.7, { wet: 0.1 });
    for (let i = 0; i < 6; i++) this.nz(this.white, t + 0.05 + i * rnd(0.02, 0.06), 0.025, 0.12 * v, 'bandpass', rnd(2500, 6000), 2, { wet: 0.06 });
  }
  item(t, mat, v = 1) { // アイテムを動かす時の素材ごとの軽い接触音
    const o = { bus: this.ui, wet: 0 }; v *= 1.5;
    if (mat === 'stone') { this.nz(this.white, t, 0.04, 0.12 * v, 'bandpass', 1400, 1.2, o); this.osc('sine', 320, t, 0.05, 0.08 * v, o, 200); }
    else if (mat === 'wood') { this.osc('triangle', 480, t, 0.07, 0.1 * v, o, 380); this.nz(this.pink, t, 0.05, 0.06 * v, 'bandpass', 900, 3, o); }
    else if (mat === 'metal') { for (const [k, a] of [[1, 1], [2.7, 0.5]]) this.osc('sine', 1900 * k, t, 0.15, 0.04 * v * a, { ...o, a: 0.001 }); }
    else this.nz(this.pink, t, 0.12, 0.08 * v, 'bandpass', 1300, 0.8, { ...o, a: 0.02 }, 600);
  }
  foot(t, surf, v = 1, run = false) { // 地面の材質ごとの足音
    const o = { wet: this.cave ? 0.35 : 0.04 }, k = (run ? 1.25 : 1) * v * 1.7;
    if (surf === 'sand') this.nz(this.pink, t, 0.12, 0.16 * k, 'bandpass', 1500, 0.6, { ...o, a: 0.02 }, 700);
    else if (surf === 'rock' || surf === 'snow') { if (surf === 'snow') this.nz(this.white, t, 0.14, 0.12 * k, 'bandpass', 2600, 1.5, { ...o, a: 0.02 }); else { this.osc('sine', 140, t, 0.05, 0.12 * k, o, 80); this.nz(this.white, t, 0.04, 0.1 * k, 'bandpass', 2400, 1, o); } }
    else if (surf === 'water') { this.nz(this.white, t, 0.2, 0.18 * k, 'bandpass', 900, 1, { ...o, a: 0.01 }, 2400); this.osc('sine', 420, t + 0.03, 0.08, 0.05 * k, o, 700); }
    else if (surf === 'wood') { this.osc('triangle', 170, t, 0.07, 0.16 * k, o, 110); this.nz(this.pink, t, 0.05, 0.08 * k, 'bandpass', 700, 2, o); }
    else { this.nz(this.pink, t, 0.1, 0.12 * k, 'bandpass', 3200, 0.7, { ...o, a: 0.01 }); this.nz(this.brown, t, 0.06, 0.12 * k, 'lowpass', 300, 0.7, o); } // 草むら
  }
  gear(t, kind, v = 1) { // 走る時の装備のこすれ
    if (kind === 'metal') { this.osc('sine', rnd(2600, 3600), t, 0.08, 0.02 * v, { wet: 0.03, a: 0.001 }); this.osc('sine', rnd(4000, 5200), t + 0.02, 0.06, 0.012 * v, { wet: 0.03, a: 0.001 }); }
    else this.nz(this.pink, t, 0.12, 0.035 * v, 'bandpass', 700, 2.5, { wet: 0.02, a: 0.03 });
  }
  bird(t, v, P) { // 鳥のさえずり（音程の跳ねる短いフレーズ）
    const n = 2 + Math.floor(Math.random() * 5), base = rnd(2200, 4200);
    for (let i = 0; i < n; i++) { const f = base * rnd(0.85, 1.25), tt = t + i * rnd(0.08, 0.16); this.osc('sine', f, tt, rnd(0.05, 0.1), 0.05 * v, { ...P, wet: 0.2, a: 0.005 }, f * rnd(0.7, 1.4)); }
  }
  // プレイヤーの足音：立っている場所から材質を決める
  step(p) {
    if (!this.ctx) return; const W = G.world, x = p.pos.x, z = p.pos.z; let surf = 'grass';
    if (p.zone) surf = 'rock'; else { const th = W.terrainH(x, z); if (th < 0.15 && th > -1.5) surf = 'water'; else if (p.pos.y > th + 0.3) surf = 'wood'; else { const b = W.biomeAt(x, z); surf = b === 1 ? 'sand' : b === 5 ? 'snow' : b === 6 || b === 7 ? 'rock' : 'grass'; } }
    this.play('foot', p.crouch ? 0.35 : p.sprint ? 1.1 : 0.75, 1, { surf, run: p.sprint });
    if (p.sprint) { const ids = Object.values(p.eq || {}).filter(Boolean).map(e => e.id.split('_')[0]); if (ids.length) this.play('gear', 1, 1, { kind: ids.some(k => /flak|riot|metal|scuba|tek/.test(k)) ? 'metal' : 'leather' }); }
  }
  // ---- 環境音（ずっと鳴っている層。ゲインを場所・時間・天候で変える） ----
  bed(buf, ft, f, q) { const c = this.ctx, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(); s.buffer = buf; s.loop = true; fl.type = ft; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(this.amb); s.start(0, Math.random()); return { g, fl, s }; }
  ambient() {
    const c = this.ctx;
    this.L = { wind: this.bed(this.brown, 'lowpass', 420, 0.5), leaves: this.bed(this.pink, 'bandpass', 4200, 0.5), insects: this.bed(this.white, 'bandpass', 6200, 6), river: this.bed(this.pink, 'bandpass', 900, 0.4),
      waves: this.bed(this.brown, 'lowpass', 650, 0.4), rain: this.bed(this.pink, 'bandpass', 2600, 0.5), cave: this.bed(this.brown, 'lowpass', 130, 0.6) };
    // 虫の声のゆらぎ（AM）
    const am = c.createOscillator(), amg = c.createGain(); am.frequency.value = 13; amg.gain.value = 0.5; am.connect(amg); const ig = c.createGain(); ig.gain.value = 0.5; amg.connect(ig.gain); this.L.insects.fl.disconnect(); this.L.insects.fl.connect(ig); ig.connect(this.L.insects.g); am.start();
    this.rainG = this.L.rain.g; this.windG = this.L.wind.g;
    this.tick = setInterval(() => this.ambTick(), 250);
  }
  set(k, v, tc = 1.2) { const L = this.L[k]; if (L) L.g.gain.setTargetAtTime(Math.max(0, v), this.ctx.currentTime, tc); }
  ambTick() {
    if (!this.ctx || !G.started || !G.player || !G.world) return; const p = G.player, W = G.world, t = this.ctx.currentTime;
    const zone = p.zone, cave = !!(zone && zone.kind === 'cave'); this.cave = cave;
    const night = G.game ? G.game.night || 0 : 0, wx = G.weather && G.weather.cur ? G.weather.cur : { wind: 0.3, pr: 0 }, wind = wx.wind || 0.3;
    const pc = G.weather && G.weather.localPrecip ? G.weather.localPrecip() : { kind: null, i: 0 }, rain = pc.kind === 'rain' ? pc.i : 0, wetAir = (wx.pr || 0);
    let forest = 0, beach = 0, river = 0, snow = 0;
    if (!zone) { const b = W.biomeAt(p.pos.x, p.pos.z), reg = W.regionAt ? W.regionAt(p.pos.x, p.pos.z, b) : ''; forest = (b === 3 || b === 4) ? 1 : 0; snow = b === 5 || pc.kind === 'snow' ? 1 : 0; river = reg === 'river' ? 1 : 0;
      let sea = 99; for (const [dx, dz] of [[30, 0], [-30, 0], [0, 30], [0, -30], [21, 21], [-21, 21], [21, -21], [-21, -21], [0, 0]]) if (W.terrainH(p.pos.x + dx, p.pos.z + dz) < 0) sea = Math.min(sea, Math.hypot(dx, dz)); beach = sea < 99 ? Math.max(0.3, 1 - sea / 45) : 0; }
    const out = zone ? 0 : 1;
    this.set('wind', out * (0.05 + wind * 0.09 + snow * 0.05 + (p.pos.y > 60 ? 0.05 : 0)) * (0.7 + 0.3 * Math.sin(t * 0.31) * Math.sin(t * 0.13)), 0.8);
    this.L.wind.fl.frequency.setTargetAtTime(300 + wind * 500 + Math.sin(t * 0.4) * 120, t, 0.8);
    this.set('leaves', out * forest * (0.02 + wind * 0.05) * (0.6 + 0.4 * Math.sin(t * 0.5 + 1)), 0.6);
    this.set('insects', out * (1 - snow) * (night > 0.5 ? 0.035 : forest * 0.012) * (wetAir > 0.3 ? 0.2 : 1));
    this.set('river', out * river * 0.07); this.set('waves', out * beach * 0.12 * (0.55 + 0.45 * Math.sin(t * 0.55)), 0.9);
    this.set('rain', out * rain * 0.16 + (pc.kind === 'snow' ? 0 : 0)); this.set('cave', cave ? 0.07 : 0);
    // 鳥（昼）・洞窟の水滴・遠くの生き物の声
    if (!zone && !snow && night < 0.4 && wetAir < 0.4 && Math.random() < 0.06 + forest * 0.05) { const a = Math.random() * 6.28, r = rnd(12, 45); this.play('bird', 1, 1, { pos: [p.pos.x + Math.cos(a) * r, p.pos.y + rnd(4, 14), p.pos.z + Math.sin(a) * r], maxD: 80 }); }
    if (cave && Math.random() < 0.35) { const a = Math.random() * 6.28, r = rnd(3, 22); this.play('drip', rnd(0.6, 1.2), 1, { pos: [p.pos.x + Math.cos(a) * r, p.pos.y + rnd(2, 7), p.pos.z + Math.sin(a) * r], maxD: 40 }); }
    // v12.5：洞窟の奥の音（風が抜ける反響・遠い地響き・闇の奥の唸り声・溶岩の泡）。入口近くは外の風の音が残り、奥へ行くほど洞窟の音になる
    if (cave) { const en = zone.entrance, deep = en ? Math.min(1, Math.max(0, (Math.hypot(p.pos.x - en.x, p.pos.z - en.z) - 6) / 40)) : 1;
      this.set('wind', (1 - deep) * 0.07, 0.8); this.set('cave', 0.04 + deep * 0.07);
      const far = (r0, r1) => { const a = Math.random() * 6.28, r = rnd(r0, r1); return [p.pos.x + Math.cos(a) * r, p.pos.y + rnd(-2, 6), p.pos.z + Math.sin(a) * r]; };
      if (Math.random() < 0.02 + deep * 0.03) this.play('cavewind', 0.5 + deep * 0.6, 1, { pos: far(15, 45), maxD: 90 });
      if (Math.random() < deep * 0.006) this.play('rumble', 0.6, 1, { pos: far(30, 70), maxD: 120 });
      if (Math.random() < deep * 0.008) this.roar(t + 0.01, 0.25 + deep * 0.2, rnd(0.45, 0.8), { pos: far(40, 80), maxD: 130 });
      if (zone.theme === 'magma' && W.caveLavaNear && W.caveLavaNear(p.pos.x, p.pos.z, zone) && Math.random() < 0.5) this.play('lavabub', 0.8, 1, { pos: far(2, 8), maxD: 30 }); }
    else if (!zone && W.caveEntrances) { for (const e of W.caveEntrances) { const d = Math.hypot(p.pos.x - e.x, p.pos.z - e.z); if (d < 25 && Math.random() < 0.03) this.play('cavewind', 0.35 * (1 - d / 25), 1, { pos: [e.x, e.y + 3, e.z], maxD: 40 }); } }
    if (!zone && Math.random() < 0.004) { const a = Math.random() * 6.28, r = rnd(140, 220); this.roar(t + 0.01, 0.5, rnd(0.5, 1.2), { pos: [p.pos.x + Math.cos(a) * r, p.pos.y + 10, p.pos.z + Math.sin(a) * r], maxD: 260 }); }
    // 体の危険：心音と耳鳴り（音がこもる）・荒い呼吸・歯の震え
    const hpF = p.hp / (p.maxHp || 100); this.muffle.frequency.setTargetAtTime(hpF < 0.2 && !p.dead ? 700 + hpF * 6000 : this.nyq, t, 0.4);
    if (hpF < 0.3 && !p.dead) { this.hbT = (this.hbT || 0) - 0.25; if (this.hbT <= 0) { this.play('heart', 0.6 + (0.3 - hpF) * 1.5); this.hbT = 0.5 + hpF * 2.2; }
      if (hpF < 0.15 && !this.tinn) { const o = c => { const s = this.ctx.createOscillator(), g = this.ctx.createGain(); s.frequency.value = 7800; g.gain.value = 0; g.gain.setTargetAtTime(0.012, this.ctx.currentTime, 0.6); s.connect(g); g.connect(this.master); s.start(); return { s, g }; }; this.tinn = o(); } }
    if ((hpF >= 0.15 || p.dead) && this.tinn) { const T = this.tinn; T.g.gain.setTargetAtTime(0, t, 0.4); setTimeout(() => { try { T.s.stop(); } catch { } }, 2000); this.tinn = null; }
    if (p.exh && !p.dead) { this.pantT = (this.pantT || 0) - 0.25; if (this.pantT <= 0) { this.play('pant', 1); this.pantT = 0.95; } }
    if (p.cold > 4 && !p.dead) { this.chT = (this.chT || 0) - 0.25; if (this.chT <= 0) { this.play('chatter', Math.min(1, 0.35 + p.cold / 20)); this.chT = rnd(2.5, 5); } }
    // 近くの大きな生き物の息づかい
    this.brT = (this.brT || 0) - 0.25;
    if (this.brT <= 0 && G.cr) { this.brT = rnd(2.2, 3.6); let best = null, bd = 16; let bs = 1; for (const cr of G.cr.list.values()) { if (cr.dead || cr.rider === G.code) continue; const d = Math.hypot(cr.x - p.pos.x, cr.y - p.pos.y, cr.z - p.pos.z); if (d >= bd) continue; const sc = G.cr.scaleOf ? G.cr.scaleOf(cr) : 1; if (sc > 1.3) { bd = d; best = cr; bs = sc; } }
      if (best) { this.play3d('breath', best.x, best.y + bs, best.z, 1, Math.max(0.4, 1.3 / Math.sqrt(bs))); const m = G.cr.models && G.cr.modelFor ? G.cr.modelFor(best) : null; if (m && m.fur && best.state !== 'idle') this.play3d('rustle', best.x, best.y + bs, best.z, 0.8, 1); } }
  }
}
