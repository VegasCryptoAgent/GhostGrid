/**
 * GhostGrid Vitals Panel - Time-series charts of heartbeat + breathing + presence
 */
import { LitElement, html, css } from 'lit';
import { customElement } from 'lit/decorators.js';
import { effect } from '@preact/signals-core';
import { vitalsHistory, vitals, personCount, lastSNR, lastBMag } from '../store/appStore';

@customElement('gg-vitals-panel')
export class GGVitalsPanel extends LitElement {
  static styles = css`
    :host {
      display: flex;
      flex-direction: column;
      background: var(--bg-1);
      border-right: 1px solid var(--line);
      overflow: hidden;
    }

    .header {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 12px;
      border-bottom: 1px solid var(--line);
      flex-shrink: 0;
    }

    .title {
      font-size: 9.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.07em;
      color: var(--ink-3);
    }

    .stats-row {
      display: flex;
      gap: 12px;
      margin-left: auto;
    }

    .stat {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
    }

    .stat .lbl {
      font-size: 8px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--ink-4);
      font-weight: 600;
    }

    .stat .v {
      font-family: var(--mono);
      font-size: 12px;
      font-weight: 600;
    }

    .stat .v.amber { color: var(--accent); }
    .stat .v.cyan { color: var(--accent-2); }
    .stat .v.mint { color: var(--accent-4); }

    .charts {
      flex: 1;
      display: grid;
      grid-template-columns: 1fr 1fr 1fr;
      gap: 0;
      min-height: 0;
    }

    .chart-wrap {
      position: relative;
      overflow: hidden;
      border-right: 1px solid var(--line);
    }
    .chart-wrap:last-child { border-right: none; }

    .chart-label {
      position: absolute;
      top: 6px;
      left: 8px;
      font-size: 8.5px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--ink-3);
      pointer-events: none;
      z-index: 2;
    }

    .chart-val {
      position: absolute;
      top: 6px;
      right: 8px;
      font-family: var(--mono);
      font-size: 11px;
      font-weight: 700;
      pointer-events: none;
      z-index: 2;
    }

    canvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
    }
  `;

  override connectedCallback() {
    super.connectedCallback();
    effect(() => {
      vitalsHistory.value; vitals.value; personCount.value; lastBMag.value;
      this.requestUpdate();
    });
  }

  override updated() {
    this.drawChart('hr-canvas', 'heartRate', 'var(--accent)', 40, 120);
    this.drawChart('br-canvas', 'breathRate', 'var(--accent-4)', 5, 30);
    this.drawChart('bm-canvas', 'bMag', 'var(--accent-2)', null, null, true);
  }

  private drawChart(
    id: string,
    field: keyof { heartRate: number; breathRate: number; pAlive: number; bMag: number },
    color: string,
    yMin: number | null,
    yMax: number | null,
    isBmag = false
  ) {
    const canvas = this.renderRoot.querySelector<HTMLCanvasElement>(`#${id}`);
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    const w = canvas.width = canvas.offsetWidth;
    const h = canvas.height = canvas.offsetHeight;
    ctx.clearRect(0, 0, w, h);

    const hist = vitalsHistory.value;
    if (hist.length < 2) return;

    // Resolve CSS var colors
    const resolvedColor = isBmag ? '#3db4d4' : field === 'heartRate' ? '#f0a030' : '#4ad0a0';

    // Fill background
    ctx.fillStyle = '#080c10';
    ctx.fillRect(0, 0, w, h);

    // Grid lines
    ctx.strokeStyle = 'rgba(100,140,200,0.06)';
    ctx.lineWidth = 0.5;
    for (let i = 1; i < 4; i++) {
      const y = (h * i) / 4;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }

    const values = hist.map(p => p[field] as number);
    const lo = yMin ?? Math.min(...values) * 0.95;
    const hi = yMax ?? Math.max(...values) * 1.05;
    const range = hi - lo || 1;

    const pts = values.map((v, i) => ({
      x: (i / (values.length - 1)) * w,
      y: h - ((v - lo) / range) * (h - 16) - 8
    }));

    // Fill gradient
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, resolvedColor + '30');
    grad.addColorStop(1, resolvedColor + '00');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, h);
    pts.forEach(p => ctx.lineTo(p.x, p.y));
    ctx.lineTo(pts[pts.length - 1].x, h);
    ctx.closePath();
    ctx.fill();

    // Line
    ctx.strokeStyle = resolvedColor;
    ctx.lineWidth = 1.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    pts.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
    ctx.stroke();

    // Endpoint dot
    const last = pts[pts.length - 1];
    ctx.fillStyle = resolvedColor;
    ctx.shadowColor = resolvedColor;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(last.x, last.y, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  override render() {
    const v = vitals.value;
    const bMag = lastBMag.value * 1e12; // pT

    return html`
      <div class="header">
        <span class="title">Vital Signs</span>
        <div class="stats-row">
          <div class="stat">
            <span class="lbl">HR</span>
            <span class="v amber">${v.heartRate.toFixed(0)}</span>
          </div>
          <div class="stat">
            <span class="lbl">BR</span>
            <span class="v mint">${v.breathRate.toFixed(0)}</span>
          </div>
          <div class="stat">
            <span class="lbl">SNR</span>
            <span class="v cyan">${lastSNR.value.toFixed(1)}</span>
          </div>
        </div>
      </div>

      <div class="charts">
        <div class="chart-wrap">
          <span class="chart-label">Heart Rate</span>
          <span class="chart-val" style="color:var(--accent)">${v.heartRate.toFixed(1)} BPM</span>
          <canvas id="hr-canvas"></canvas>
        </div>
        <div class="chart-wrap">
          <span class="chart-label">Breath Rate</span>
          <span class="chart-val" style="color:var(--accent-4)">${v.breathRate.toFixed(1)} /min</span>
          <canvas id="br-canvas"></canvas>
        </div>
        <div class="chart-wrap">
          <span class="chart-label">|B| field</span>
          <span class="chart-val" style="color:var(--accent-2)">${bMag.toFixed(2)} pT</span>
          <canvas id="bm-canvas"></canvas>
        </div>
      </div>
    `;
  }
}
