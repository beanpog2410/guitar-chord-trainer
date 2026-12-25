/**
 * Biểu đồ trực tiếp khi đang thu: âm lượng micro (dạng sóng) chạy từ phải sang trái trong `span` giây gần nhất,
 * thêm đường độ lệch cent (lên dây) hoặc vạch lần gảy (vòng hợp âm).
 */
export class LiveChart {
  private pts: { t: number; level: number; cents: number | null }[] = [];
  private marks: { t: number; ok: boolean; label: string }[] = [];
  private raf = 0;
  private dirty = false;

  constructor(
    readonly canvas: HTMLCanvasElement,
    readonly mode: 'tuner' | 'play',
    readonly inTuneCents = 3,
    readonly span = 8,
  ) {}

  reset(): void {
    this.pts = [];
    this.marks = [];
    this.request();
  }

  push(t: number, level: number, cents: number | null = null): void {
    this.pts.push({ t, level, cents });
    while (this.pts.length && this.pts[0].t < t - this.span - 1) this.pts.shift();
    this.request();
  }

  mark(t: number, ok: boolean, label: string): void {
    this.marks.push({ t, ok, label });
    while (this.marks.length && this.marks[0].t < t - this.span - 1) this.marks.shift();
    this.request();
  }

  private request(): void {
    if (this.dirty) return;
    this.dirty = true;
    this.raf = requestAnimationFrame(() => {
      this.dirty = false;
      this.draw();
    });
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
    this.dirty = false;
  }

  draw(): void {
    const c = this.canvas;
    const dpr = window.devicePixelRatio || 1;
    const W = c.clientWidth || 300;
    const H = c.clientHeight || 120;
    if (c.width !== Math.round(W * dpr)) c.width = Math.round(W * dpr);
    if (c.height !== Math.round(H * dpr)) c.height = Math.round(H * dpr);
    const g = c.getContext('2d');
    if (!g) return;
    const css = getComputedStyle(c);
    const col = (v: string, fb: string) => css.getPropertyValue(v).trim() || fb;
    const ok = col('--ok', '#16a085'),
      acc = col('--acc', '#e8553d'),
      mute = col('--mute', '#7a6455'),
      wood = col('--wood', '#6b3b25');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const now = this.pts.length ? this.pts[this.pts.length - 1].t : 0;
    const x = (t: number) => W - ((now - t) / this.span) * W;
    const mid = H / 2;

    // dạng sóng: âm lượng đối xứng quanh đường giữa
    g.fillStyle = wood;
    g.globalAlpha = 0.35;
    const lvMax = Math.max(0.05, ...this.pts.map((p) => p.level));
    for (const p of this.pts) {
      const h = Math.min(1, p.level / lvMax) * (H / 2 - 4);
      g.fillRect(x(p.t), mid - h, Math.max(1.5, W / (this.span * 60)), h * 2);
    }
    g.globalAlpha = 1;

    if (this.mode === 'tuner') {
      const y = (cents: number) => mid - (Math.max(-50, Math.min(50, cents)) / 50) * (H / 2 - 6);
      g.fillStyle = ok;
      g.globalAlpha = 0.15;
      g.fillRect(0, y(this.inTuneCents), W, y(-this.inTuneCents) - y(this.inTuneCents));
      g.globalAlpha = 1;
      g.strokeStyle = ok;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(0, mid);
      g.lineTo(W, mid);
      g.stroke();
      g.strokeStyle = acc;
      g.lineWidth = 2.5;
      g.beginPath();
      let pen = false;
      for (const p of this.pts) {
        if (p.cents == null) {
          pen = false;
          continue;
        }
        if (pen) g.lineTo(x(p.t), y(p.cents));
        else g.moveTo(x(p.t), y(p.cents));
        pen = true;
      }
      g.stroke();
      g.fillStyle = mute;
      g.font = '11px system-ui, sans-serif';
      g.fillText('+50 cent', 4, 12);
      g.fillText('−50', 4, H - 4);
      const last = [...this.pts].reverse().find((p) => p.cents != null && now - p.t < 0.3);
      if (last?.cents != null) {
        g.fillStyle = Math.abs(last.cents) <= this.inTuneCents ? ok : acc;
        g.font = '600 14px system-ui, sans-serif';
        const txt = `${last.cents > 0 ? '+' : ''}${last.cents.toFixed(1)} cent`;
        g.fillText(txt, W - g.measureText(txt).width - 6, 16);
      }
    } else {
      g.font = '600 12px system-ui, sans-serif';
      for (const m of this.marks) {
        g.strokeStyle = g.fillStyle = m.ok ? ok : acc;
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(x(m.t), 4);
        g.lineTo(x(m.t), H - 4);
        g.stroke();
        g.fillText(m.label, x(m.t) + 3, 14);
      }
      g.fillStyle = mute;
      g.font = '11px system-ui, sans-serif';
      g.fillText('Vạch xanh: app nhận đúng · đỏ: nghe ra hợp âm khác', 4, H - 6);
    }
  }
}
