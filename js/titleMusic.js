// v8：タイトル画面の音楽と環境音（すべて Web Audio で合成。外部の音源ファイルは使わない）
// ・重厚なオーケストラ調のメインテーマ（ニ短調）：弦楽器のパッド、合唱、ホルンの旋律、ティンパニ、低い太鼓
// ・環境音：風、ジャングルの鳥、古代遺跡の低い共鳴、遠くで響く恐竜の咆哮
import { G } from './state.js';

const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
const BPM = 66, BEAT = 60 / BPM, BAR = BEAT * 4;
// 2小節ずつのコード（MIDIノート）と、その間のホルンの旋律 [音, 拍数]
const CH = [
  { n: 'Dm', v: [38, 45, 50, 53, 57, 62], r: 38, m: [[62, 4], [69, 4]] },
  { n: 'Bb', v: [34, 41, 46, 50, 53, 58], r: 34, m: [[67, 2], [65, 2], [62, 4]] },
  { n: 'F', v: [41, 48, 53, 57, 60, 65], r: 41, m: [[65, 3], [67, 1], [69, 4]] },
  { n: 'C', v: [36, 43, 48, 52, 55, 60], r: 36, m: [[67, 2], [64, 2], [60, 4]] },
  { n: 'Dm', v: [38, 45, 50, 53, 57, 62], r: 38, m: [[62, 2], [65, 2], [69, 4]] },
  { n: 'Bb', v: [34, 41, 46, 50, 53, 58], r: 34, m: [[70, 3], [69, 1], [65, 4]] },
  { n: 'Gm', v: [31, 38, 43, 46, 50, 55], r: 31, m: [[67, 2], [70, 2], [74, 4]] },
  { n: 'A', v: [33, 40, 45, 49, 52, 57], r: 33, m: [[73, 4], [69, 4]] },
];
// 曲の流れ：静かな導入 → 主題 → 主題（刻みと太鼓が加わる）→ くり返し
const PLAN = [{ ch: [0, 1, 2, 3], lvl: 0 }, { ch: [0, 1, 2, 3, 4, 5, 6, 7], lvl: 1 }, { ch: [0, 1, 2, 3, 4, 5, 6, 7], lvl: 2 }, { ch: [0, 1, 6, 7], lvl: 0.5 }];

export class TitleMusic {
  constructor(A) { this.A = A; this.on = false; }
  start() {
    const A = this.A, c = A.ctx; if (!c || this.on) return; this.on = true;
    this.bus = c.createGain(); this.bus.gain.value = 0.0001; this.bus.connect(A.master);
    this.bus.gain.setTargetAtTime(Math.max(0.0001, G.settings.music ?? 0.8), c.currentTime + 0.05, 1.4);
    this.mus = c.createGain(); this.mus.gain.value = 0.9; this.mus.connect(this.bus);
    const rv = c.createConvolver(); rv.buffer = A.ir(4.6, 1.7, [], 0.45); this.rev = c.createGain(); this.rev.gain.value = 0.55; this.rev.connect(rv); rv.connect(this.bus);
    this.amb = c.createGain(); this.amb.gain.value = 0.85; this.amb.connect(this.bus);
    this.srcs = []; this.ambience();
    this.sec = 0; this.ci = 0; this.next = c.currentTime + 0.4; this.timer = setInterval(() => this.tick(), 200); this.tick();
  }
  stop(fade = 1.6) {
    if (!this.on) return; this.on = false; const c = this.A.ctx; clearInterval(this.timer); clearTimeout(this.roarTo); clearTimeout(this.birdTo);
    this.bus.gain.cancelScheduledValues(c.currentTime); this.bus.gain.setTargetAtTime(0.0001, c.currentTime, fade / 4);
    const bus = this.bus, srcs = this.srcs; setTimeout(() => { for (const s of srcs) try { s.stop(); } catch { } try { bus.disconnect(); } catch { } }, fade * 1000 + 600);
  }
  setVol(v) { if (this.on) this.bus.gain.setTargetAtTime(Math.max(0.0001, v), this.A.ctx.currentTime, 0.2); }
  // ---- 楽器 ----
  out(node, wet = 0.45) { node.connect(this.mus); if (wet > 0) { const s = this.A.ctx.createGain(); s.gain.value = wet; node.connect(s); s.connect(this.rev); } }
  pad(t, notes, dur, v, cut = 1500) { // 弦楽器のパッド：わずかにずらしたノコギリ波を重ね、ゆっくり立ち上がる
    const c = this.A.ctx, g = c.createGain(), lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = cut; lp.Q.value = 0.5; lp.connect(g);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + Math.min(1.6, dur * 0.3)); g.gain.setValueAtTime(v, t + dur - 0.2); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 2.0);
    for (const m of notes) for (const d of [-8, 0, 7]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = d + (Math.random() - 0.5) * 4; const og = c.createGain(); og.gain.value = 0.11 / Math.sqrt(notes.length); o.connect(og); og.connect(lp); o.start(t); o.stop(t + dur + 2.1); }
    this.out(g, 0.5);
  }
  choir(t, notes, dur, v) { // 合唱「アー」：フォルマントで声らしく
    const c = this.A.ctx, g = c.createGain(), sum = c.createGain(); sum.gain.value = 1;
    for (const [f, q, a] of [[720, 7, 1], [1120, 8, 0.55], [2650, 9, 0.22]]) { const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q; const bg = c.createGain(); bg.gain.value = a; sum.connect(bp); bp.connect(bg); bg.connect(g); }
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + Math.min(2.4, dur * 0.4)); g.gain.setValueAtTime(v, t + dur - 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 2.4);
    const vib = c.createOscillator(), vg = c.createGain(); vib.frequency.value = 4.8; vg.gain.value = 5; vib.connect(vg); vib.start(t); vib.stop(t + dur + 2.5);
    for (const m of notes) for (const d of [-6, 5]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = d; vg.connect(o.detune); const og = c.createGain(); og.gain.value = 0.5 / notes.length; o.connect(og); og.connect(sum); o.start(t); o.stop(t + dur + 2.5); }
    this.out(g, 0.75);
  }
  horn(t, m, dur, v) { // ホルン：息の立ち上がりで明るくなる金管（1オクターブ下を重ねる）
    const c = this.A.ctx, g = c.createGain(), lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1.2; lp.frequency.setValueAtTime(320, t); lp.frequency.linearRampToValueAtTime(1700, t + 0.28); lp.frequency.setTargetAtTime(1100, t + 0.35, 0.6); lp.connect(g);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.14); g.gain.setTargetAtTime(v * 0.8, t + 0.2, 0.5); g.gain.setValueAtTime(v * 0.8, t + dur - 0.12); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.7);
    for (const [k, type, a] of [[1, 'sawtooth', 0.5], [1, 'square', 0.18], [0.5, 'sawtooth', 0.35]]) { const o = c.createOscillator(); o.type = type; o.frequency.value = hz(m) * k; o.detune.value = (Math.random() - 0.5) * 6; const og = c.createGain(); og.gain.value = a; o.connect(og); og.connect(lp); o.start(t); o.stop(t + dur + 0.8); }
    this.out(g, 0.5);
  }
  timp(t, m, v, roll = 0) { // ティンパニ（ロールは小さく速く何度も）
    const c = this.A.ctx, A = this.A; const hits = roll ? Math.floor(roll / 0.07) : 1;
    for (let k = 0; k < hits; k++) { const tk = t + k * 0.07, vk = roll ? v * (0.25 + 0.75 * k / hits) : v; const o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(hz(m) * 1.09, tk); o.frequency.exponentialRampToValueAtTime(hz(m), tk + 0.12);
      g.gain.setValueAtTime(0.0001, tk); g.gain.exponentialRampToValueAtTime(vk, tk + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, tk + (roll ? 0.4 : 1.8)); o.connect(g); o.start(tk); o.stop(tk + 2); this.out(g, 0.35);
      A.nz(A.white, tk, 0.18, vk * 0.35, 'lowpass', 420, 0.7, {}, 160, this.mus); }
  }
  boom(t, v) { const A = this.A; A.osc('sine', 55, t, 1.5, v, { a: 0.01 }, 34, this.mus); A.nz(A.brown, t, 0.5, v * 0.5, 'lowpass', 180, 0.7, {}, 60, this.mus); } // 低い太鼓
  spic(t, m, v) { const c = this.A.ctx, o = c.createOscillator(), g = c.createGain(), lp = c.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = hz(m); lp.type = 'lowpass'; lp.frequency.value = 1400; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22); o.connect(lp); lp.connect(g); o.start(t); o.stop(t + 0.3); this.out(g, 0.3); } // 弦の刻み
  bell(t, m, v) { const A = this.A, c = A.ctx; for (const [k, a] of [[1, 1], [2.01, 0.4], [3.98, 0.15]]) { const o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.value = hz(m) * k; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v * a, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.5); o.connect(g); o.start(t); o.stop(t + 3.6); this.out(g, 0.9); } } // 神秘的な鐘
  // ---- 作曲（先読みして予約） ----
  tick() {
    const c = this.A.ctx; if (!this.on || !c) return;
    while (this.next < c.currentTime + 1.5) {
      const P = PLAN[this.sec % PLAN.length], ch = CH[P.ch[this.ci]], t = this.next, L = P.lvl, dur = BAR * 2;
      this.pad(t, ch.v.slice(1), dur, 0.16 + 0.05 * Math.min(1, L), L >= 1 ? 1900 : 1100); // 弦
      this.pad(t, [ch.r, ch.r + 12], dur, 0.12, 600); // 低弦
      this.choir(t, ch.v.slice(3).map(m => m + 12), dur, 0.05 + 0.05 * Math.min(1, L));
      if (L >= 1) { let bt = 0; for (const [m, b] of ch.m) { this.horn(t + bt * BEAT, m, b * BEAT * 0.97, L >= 2 ? 0.13 : 0.1); bt += b; } }
      const tr = ch.r < 36 ? ch.r + 12 : ch.r, tf = tr + 7 > 48 ? tr - 5 : tr + 7; // ティンパニの音域（D2〜C3あたり）
      if (L >= 1) { this.timp(t, tr, 0.45); this.timp(t + BAR, tf, 0.3); this.timp(t + BAR * 2 - BEAT, tr, 0.3, BEAT * 0.9); }
      if (L >= 2) for (let k = 0; k < 16; k++) this.spic(t + k * BEAT / 2, (k % 4 === 2 ? ch.r + 19 : ch.r + 12), 0.05 + (k % 4 === 0 ? 0.025 : 0));
      if (L >= 2 || (L >= 1 && this.ci % 2 === 0)) this.boom(t, 0.5);
      if (L < 1 && this.ci % 2 === 0) this.bell(t + BEAT * 2, ch.v[ch.v.length - 1] + 12, 0.035);
      this.next += dur; this.ci++; if (this.ci >= P.ch.length) { this.ci = 0; this.sec++; }
    }
  }
  // ---- 環境音 ----
  ambience() {
    const A = this.A, c = A.ctx;
    const loop = (buf, type, f, q, v, lfoF = 0, lfoD = 0) => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = c.createGain(); g.gain.value = v;
      if (lfoF) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = lfoF; lg.gain.value = lfoD; l.connect(lg); lg.connect(fl.frequency); l.start(); this.srcs.push(l); }
      s.connect(fl); fl.connect(g); g.connect(this.amb); s.start(0, Math.random()); this.srcs.push(s); return g; };
    loop(A.brown, 'bandpass', 420, 0.6, 0.5, 0.06, 220); // 風のうなり
    loop(A.pink, 'bandpass', 1700, 2.5, 0.05, 0.11, 600); // 風が木々を抜ける音
    loop(A.pink, 'highpass', 5200, 0.7, 0.018, 0.3, 900); // 虫の声・葉擦れ
    // 古代遺跡の低い共鳴（わずかにずれた音どうしがうなる）
    const hum = c.createGain(); hum.gain.value = 0.05; const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 340; lp.connect(hum); hum.connect(this.amb);
    const trem = c.createOscillator(), tg = c.createGain(); trem.frequency.value = 0.13; tg.gain.value = 0.02; trem.connect(tg); tg.connect(hum.gain); trem.start(); this.srcs.push(trem);
    for (const [f, a] of [[55, 1], [55.35, 0.8], [82.5, 0.5], [110.4, 0.3], [164.9, 0.12]]) { const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f; const og = c.createGain(); og.gain.value = a; o.connect(og); og.connect(lp); o.start(); this.srcs.push(o); }
    // 遠くの鳥と、遠くで響く恐竜の咆哮
    const far = c.createBiquadFilter(); far.type = 'lowpass'; far.frequency.value = 900; const fg = c.createGain(); fg.gain.value = 0.55; far.connect(fg); fg.connect(this.amb); const fr = c.createGain(); fr.gain.value = 0.8; far.connect(fr); fr.connect(this.rev); this.far = far;
    const bird = () => { if (!this.on) return; try { A.bird(c.currentTime + 0.05, 0.12, { bus: this.amb, wet: 0.3 }); } catch { } this.birdTo = setTimeout(bird, 5000 + Math.random() * 9000); }; this.birdTo = setTimeout(bird, 3000);
    const roar = () => { if (!this.on) return; this.roarNow(); this.roarTo = setTimeout(roar, 26000 + Math.random() * 20000); }; this.roarTo = setTimeout(roar, 9000);
  }
  roarNow(v = 0.55) { const A = this.A; if (!this.on || !A.ctx) return; try { A.roar(A.ctx.currentTime + 0.05, v, 0.5 + Math.random() * 0.15, { bus: this.far }); } catch { } }
}
// メニューに触れた時の軽い電子音・決定音
export function uiHover() { const A = G.audio; if (!A || !A.ctx) return; const t = A.ctx.currentTime; A.osc('sine', 1320, t, 0.05, 0.035, { a: 0.003, bus: A.ui || A.sfx, wet: 0 }, 1980); A.osc('triangle', 2640, t + 0.035, 0.04, 0.015, { a: 0.003, bus: A.ui || A.sfx, wet: 0 }); }
export function uiSelect() { const A = G.audio; if (!A || !A.ctx) return; const t = A.ctx.currentTime; A.osc('sine', 660, t, 0.12, 0.05, { a: 0.004, wet: 0.2 }, 990); A.osc('sine', 990, t + 0.07, 0.18, 0.04, { a: 0.004, wet: 0.3 }, 1320); }
