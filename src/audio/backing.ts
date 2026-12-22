import { STANDARD_TUNING, midiToFreq } from '../music/notes';
import type { ChordShape } from '../music/chords';
import { stepTime, type Style } from '../music/styles';

export type SoundEvent =
  | { kind: 'click'; time: number; accent: boolean }
  | { kind: 'kick' | 'snare' | 'hat'; time: number; vel: number }
  | { kind: 'bass'; time: number; freq: number; dur: number }
  | { kind: 'pad'; time: number; freqs: number[]; dur: number };

export interface Parts {
  click: boolean;
  drums: boolean;
  bass: boolean;
  pad: boolean;
}

/**
 * Các tiếng cần phát trong một ô nhịp (thời gian tính bằng giây từ đầu ô nhịp).
 * Hàm thuần để test được: không cần Web Audio.
 */
export function barEvents(style: Style, bpm: number, root: number, shape: ChordShape, parts: Parts): SoundEvent[] {
  const ev: SoundEvent[] = [];
  const beat = 60 / bpm;
  if (parts.click) for (let b = 0; b < style.beats; b++) ev.push({ kind: 'click', time: b * beat, accent: b === 0 });
  if (parts.drums) {
    for (const k of ['kick', 'snare', 'hat'] as const)
      for (const x of style[k]) ev.push({ kind: k, time: stepTime(x.step, style, bpm), vel: x.vel ?? 1 });
  }
  if (parts.bass) {
    // bass ở quãng tám thấp: nốt gốc trong khoảng E1–D#2
    const bassMidi = 28 + ((root - 4 + 12) % 12);
    for (const x of style.bass)
      ev.push({
        kind: 'bass',
        time: stepTime(x.step, style, bpm),
        freq: midiToFreq(bassMidi + x.interval),
        dur: stepTime(x.len, style, bpm),
      });
  }
  if (parts.pad) {
    // tiếng đệm nhẹ: các nốt của thế bấm, bỏ dây trầm nhất để không lấn tiếng bass
    const freqs = shape.frets
      .map((f, i) => (f >= 0 ? STANDARD_TUNING[i] + f + 12 : -1))
      .filter((m) => m > 0)
      .slice(1)
      .map((m) => midiToFreq(m));
    ev.push({ kind: 'pad', time: 0, freqs, dur: beat * style.beats * 0.95 });
  }
  return ev.sort((a, b) => a.time - b.time);
}

let noiseBuf: AudioBuffer | null = null;
function noise(ctx: BaseAudioContext): AudioBuffer {
  if (noiseBuf && noiseBuf.sampleRate === ctx.sampleRate) return noiseBuf;
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}

function env(ctx: BaseAudioContext, out: AudioNode, t: number, peak: number, attack: number, decay: number): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  g.connect(out);
  return g;
}

/** Phát một tiếng tại thời điểm tuyệt đối `t` (giây, theo đồng hồ AudioContext). */
export function playEvent(ctx: BaseAudioContext, out: AudioNode, e: SoundEvent, t: number): void {
  switch (e.kind) {
    case 'click': {
      const o = ctx.createOscillator();
      o.frequency.value = e.accent ? 1600 : 1000;
      o.connect(env(ctx, out, t, e.accent ? 0.5 : 0.3, 0.001, 0.05));
      o.start(t);
      o.stop(t + 0.08);
      break;
    }
    case 'kick': {
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(140, t);
      o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
      o.connect(env(ctx, out, t, 0.9 * e.vel, 0.002, 0.25));
      o.start(t);
      o.stop(t + 0.3);
      break;
    }
    case 'snare':
    case 'hat': {
      const src = ctx.createBufferSource();
      src.buffer = noise(ctx);
      const f = ctx.createBiquadFilter();
      f.type = e.kind === 'hat' ? 'highpass' : 'bandpass';
      f.frequency.value = e.kind === 'hat' ? 7000 : 1800;
      src
        .connect(f)
        .connect(env(ctx, out, t, (e.kind === 'hat' ? 0.25 : 0.5) * e.vel, 0.001, e.kind === 'hat' ? 0.04 : 0.15));
      src.start(t, Math.random() * 0.5);
      src.stop(t + 0.2);
      break;
    }
    case 'bass': {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = e.freq;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 600;
      o.connect(lp).connect(env(ctx, out, t, 0.45, 0.01, Math.max(0.1, e.dur)));
      o.start(t);
      o.stop(t + e.dur + 0.1);
      break;
    }
    case 'pad': {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1800;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.06, t + 0.25);
      g.gain.setValueAtTime(0.06, t + Math.max(0.3, e.dur - 0.3));
      g.gain.linearRampToValueAtTime(0.0001, t + e.dur);
      lp.connect(g).connect(out);
      for (const f of e.freqs) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = f;
        o.detune.value = (Math.random() - 0.5) * 8;
        o.connect(lp);
        o.start(t);
        o.stop(t + e.dur + 0.05);
      }
      break;
    }
  }
}

export interface BarInfo {
  index: number;
  /** Thời điểm bắt đầu ô nhịp theo đồng hồ AudioContext. */
  time: number;
}

/**
 * Bộ lên lịch theo đồng hồ Web Audio: cứ 25 ms kiểm tra một lần và lên lịch trước mọi tiếng
 * trong 0,1 giây tới, nên nhịp không trôi dù trình duyệt bận (khác hẳn setInterval cho từng tiếng).
 */
export class Transport {
  bpm: number;
  style: Style;
  private timer: ReturnType<typeof setInterval> | undefined;
  private nextBar = 0;
  private nextBarTime = 0;
  /** Gốc thời gian và số ô nhịp kể từ lần đổi tempo gần nhất, để tính thời điểm bằng phép nhân (không cộng dồn sai số). */
  private originTime = 0;
  private originBar = 0;
  private originBpm = 0;
  private pending: { e: SoundEvent; t: number }[] = [];
  readonly out: GainNode;

  constructor(
    readonly ctx: AudioContext,
    style: Style,
    bpm: number,
    /** Trả về các tiếng của ô nhịp `index`; gọi trước khi ô nhịp bắt đầu. */
    private barSource: (index: number) => SoundEvent[],
    /** Báo khi một ô nhịp đã được lên lịch. */
    private onBar?: (bar: BarInfo) => void,
    readonly lookahead = 0.1,
    /** Hàm phát một tiếng; thay được khi test. */
    private play: (ctx: BaseAudioContext, out: AudioNode, e: SoundEvent, t: number) => void = playEvent,
  ) {
    this.style = style;
    this.bpm = bpm;
    this.out = ctx.createGain();
    this.out.gain.value = 0.8;
    this.out.connect(ctx.destination);
  }

  get running(): boolean {
    return this.timer !== undefined;
  }

  get barSeconds(): number {
    return (60 / this.bpm) * this.style.beats;
  }

  start(delay = 0.15): void {
    this.stop();
    this.nextBar = 0;
    this.nextBarTime = this.ctx.currentTime + delay;
    this.originTime = this.nextBarTime;
    this.originBar = 0;
    this.originBpm = this.bpm;
    this.tick();
    this.timer = setInterval(() => this.tick(), 25);
  }

  stop(): void {
    if (this.timer !== undefined) clearInterval(this.timer);
    this.timer = undefined;
    this.pending = [];
  }

  private tick(): void {
    const horizon = this.ctx.currentTime + this.lookahead;
    while (this.nextBarTime < horizon + this.barSeconds) {
      const t0 = this.nextBarTime;
      for (const e of this.barSource(this.nextBar)) this.pending.push({ e, t: t0 + e.time });
      this.onBar?.({ index: this.nextBar, time: t0 });
      this.nextBar++;
      if (this.bpm !== this.originBpm) {
        // đổi tempo: lấy ô nhịp vừa lên lịch làm gốc mới
        this.originTime = t0;
        this.originBar = this.nextBar - 1;
        this.originBpm = this.bpm;
      }
      this.nextBarTime = this.originTime + (this.nextBar - this.originBar) * this.barSeconds;
    }
    const due = this.pending.filter((p) => p.t < horizon);
    this.pending = this.pending.filter((p) => p.t >= horizon);
    for (const p of due) this.play(this.ctx, this.out, p.e, p.t);
  }
}
