import type L from 'leaflet';
import type { AttackId, BattleReport } from '@campus/shared';
import { ATTACK_UI, ownerColor } from '../lib/theme';

interface Fx { start: number; from: L.LatLngExpression; to: L.LatLngExpression; splash: L.LatLngExpression[]; b: BattleReport; seed: number[] }
const TRAVEL = 750, IMPACT = 900;
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/**
 * Canvas layer above the territories. Positions are geographic and projected every frame, so
 * effects stay glued to their campuses while the player pans or zooms. It only runs while something is animating.
 */
export class FxLayer {
  private canvas = document.createElement('canvas');
  private g = this.canvas.getContext('2d')!;
  private items: Fx[] = [];
  private raf = 0;
  constructor(private map: L.Map, private at: (uid: string) => L.LatLngExpression | null, private onImpact: (b: BattleReport) => void) {
    this.canvas.className = 'fx-canvas';
    map.getContainer().appendChild(this.canvas);
  }
  destroy() { cancelAnimationFrame(this.raf); this.canvas.remove(); }

  add(b: BattleReport) {
    const from = this.at(b.from), to = this.at(b.to);
    if (!from || !to) return;
    if (document.hidden) return this.onImpact(b);
    this.items.push({ start: performance.now(), from, to, b, splash: b.splash.map((s) => this.at(s.uid)).filter((x) => x !== null), seed: Array.from({ length: 24 }, Math.random) });
    setTimeout(() => this.onImpact(b), TRAVEL);
    if (!this.raf) this.raf = requestAnimationFrame(this.frame);
  }

  private frame = (now: number) => {
    const { x: w, y: h } = this.map.getSize(), r = Math.min(2, devicePixelRatio || 1);
    if (this.canvas.width !== w * r || this.canvas.height !== h * r) { this.canvas.width = w * r; this.canvas.height = h * r; }
    this.g.setTransform(r, 0, 0, r, 0, 0);
    this.g.clearRect(0, 0, w, h);
    this.items = this.items.filter((i) => now - i.start < TRAVEL + IMPACT);
    for (const i of this.items) this.draw(i, now - i.start);
    this.raf = this.items.length ? requestAnimationFrame(this.frame) : 0;
  };

  private draw(i: Fx, t: number) {
    const g = this.g, A = this.map.latLngToContainerPoint(i.from), B = this.map.latLngToContainerPoint(i.to), color = ATTACK_UI[i.b.type].color;
    const d = Math.hypot(B.x - A.x, B.y - A.y), cx = (A.x + B.x) / 2, cy = (A.y + B.y) / 2 - Math.min(160, d * 0.35);
    const pos = (k: number) => ({ x: (1 - k) ** 2 * A.x + 2 * (1 - k) * k * cx + k * k * B.x, y: (1 - k) ** 2 * A.y + 2 * (1 - k) * k * cy + k * k * B.y });
    g.save(); g.globalCompositeOperation = 'lighter'; g.strokeStyle = g.fillStyle = color; g.shadowColor = color; g.shadowBlur = 12; g.lineCap = 'round';
    if (t < TRAVEL) {
      const p = ease(t / TRAVEL);
      g.globalAlpha = 0.25; g.lineWidth = 1.5; this.path(pos, 0, 1, i.b.type);
      g.globalAlpha = 0.95; g.lineWidth = i.b.type === 'mega' ? 7 : 3; this.path(pos, Math.max(0, p - 0.28), p, i.b.type);
      this.head(i, pos, p);
    } else {
      const k = (t - TRAVEL) / IMPACT, big = i.b.type === 'mega' ? 2.2 : i.b.captured ? 1.6 : 1;
      if (i.b.captured) g.strokeStyle = g.fillStyle = g.shadowColor = ownerColor(i.b.attacker);
      for (const [pt, size] of [[B, big], ...i.splash.map((s) => [this.map.latLngToContainerPoint(s), 0.8])] as [L.Point, number][]) {
        g.globalAlpha = (1 - k) * 0.9; g.lineWidth = 3 * (1 - k) + 0.5;
        if (i.b.success) {
          for (let q = 0; q < (i.b.captured ? 3 : 2); q++) { g.beginPath(); g.arc(pt.x, pt.y, Math.max(0, (k * 62 - q * 12)) * size, 0, 7); g.stroke(); }
          i.seed.forEach((s, n) => { const a = (n / i.seed.length) * 6.283 + s, r = k ** 0.6 * (18 + s * 46) * size; g.fillRect(pt.x + Math.cos(a) * r - 1.5, pt.y + Math.sin(a) * r - 1.5, 3, 3); });
        } else { // blocked: a shield arc facing the attacker
          const a = Math.atan2(A.y - B.y, A.x - B.x); g.strokeStyle = g.shadowColor = '#cfe3ff';
          g.beginPath(); g.arc(pt.x, pt.y, 22 + k * 8, a - 0.9, a + 0.9); g.stroke();
        }
      }
      // floating damage number
      g.globalCompositeOperation = 'source-over'; g.shadowBlur = 0; g.globalAlpha = Math.min(1, 2 * (1 - k)); g.textAlign = 'center';
      g.font = `700 ${i.b.critical ? 20 : 15}px "Chakra Petch", sans-serif`; g.lineWidth = 4; g.strokeStyle = '#060b1c'; g.fillStyle = i.b.success ? '#fff' : '#9fb3dd';
      const text = i.b.captured ? 'CAPTURED' : i.b.success ? `-${i.b.damage}` : 'BLOCKED';
      g.strokeText(text, B.x, B.y - 26 - k * 26); g.fillText(text, B.x, B.y - 26 - k * 26);
    }
    g.restore();
  }

  /** The trail's shape tells attacks apart even without colour. */
  private path(pos: (k: number) => { x: number; y: number }, a: number, b: number, type: AttackId) {
    const g = this.g, steps = 26;
    g.setLineDash(type === 'cyber' ? [7, 7] : type === 'student' ? [1, 9] : type === 'mission' ? [14, 6, 2, 6] : []);
    for (const phase of type === 'research' ? [0, Math.PI] : [0]) {
      g.beginPath();
      for (let n = 0; n <= steps; n++) {
        const k = a + ((b - a) * n) / steps, p = pos(k), q = pos(Math.min(1, k + 0.01)), len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
        const off = type === 'research' ? Math.sin(k * 24 + phase) * 6 : type === 'ai' ? (n % 2 ? 5 : -5) : 0;
        g[n ? 'lineTo' : 'moveTo'](p.x - ((q.y - p.y) / len) * off, p.y + ((q.x - p.x) / len) * off);
      }
      g.stroke();
    }
    g.setLineDash([]);
  }
  private head(i: Fx, pos: (k: number) => { x: number; y: number }, p: number) {
    const g = this.g, c = pos(p), type = i.b.type;
    g.globalAlpha = 1;
    if (type === 'tech' || type === 'student') {
      for (let n = 0; n < 7; n++) { const q = pos(Math.max(0, p - n * 0.025)); g.fillRect(q.x - 2 + (i.seed[n] - 0.5) * 18, q.y - 2 + (i.seed[n + 7] - 0.5) * 18, 4, 4); }
    } else { g.beginPath(); g.arc(c.x, c.y, type === 'mega' ? 13 : type === 'knowledge' ? 8 : 5, 0, 7); g.fill(); }
  }
}
