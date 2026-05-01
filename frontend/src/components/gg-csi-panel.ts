/**
 * GhostGrid CSI Panel - WiFi Channel State Information visualization
 */
import { LitElement, html, css } from 'lit';
import { customElement } from 'lit/decorators.js';
import { effect } from '@preact/signals-core';
import { csiFrame, personCount, vitals, reIdentScore, personPose } from '../store/appStore';

@customElement('gg-csi-panel')
export class GGCSIPanel extends LitElement {
  static styles = css`
    :host {
      display: grid;
      grid-template-columns: 1fr 1fr;
      grid-template-rows: 1fr 1fr;
      gap: 1px;
      height: 100%;
      background: var(--line);
    }

    .panel {
      background: var(--bg-1);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      position: relative;
    }

    .panel-header {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 12px;
      border-bottom: 1px solid var(--line);
      flex-shrink: 0;
      background: var(--bg-1);
    }

    .panel-title {
      font-size: 9.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.07em;
      color: var(--ink-3);
    }

    .dot { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; }
    .dot.cyan { background: var(--accent-2); }
    .dot.amber { background: var(--accent); }
    .dot.mint { background: var(--accent-4); }
    .dot.rose { background: var(--accent-3); }

    canvas { flex: 1; display: block; width: 100%; }

    .overlay-stats {
      position: absolute;
      bottom: 8px;
      left: 8px;
      display: flex;
      gap: 6px;
    }

    .mini-stat {
      background: rgba(8,12,16,0.85);
      backdrop-filter: blur(8px);
      border: 1px solid var(--line);
      border-radius: 4px;
      padding: 4px 8px;
      font-size: 9.5px;
    }

    .mini-stat .k { color: var(--ink-3); font-size: 8px; text-transform: uppercase; letter-spacing: 0.06em; }
    .mini-stat .v { font-family: var(--mono); font-weight: 600; }
    .mini-stat .v.cyan { color: var(--accent-2); }
    .mini-stat .v.amber { color: var(--accent); }
    .mini-stat .v.mint { color: var(--accent-4); }

    /* Person badge */
    .person-badge {
      position: absolute;
      top: 48px;
      right: 10px;
      background: oklch(0.78 0.14 195 / 0.15);
      border: 1px solid oklch(0.78 0.14 195 / 0.4);
      border-radius: var(--radius-sm);
      padding: 6px 10px;
      font-size: 11px;
      font-weight: 600;
      color: var(--accent-2);
    }
  `;

  override connectedCallback() {
    super.connectedCallback();
    effect(() => {
      csiFrame.value; personCount.value; vitals.value; personPose.value;
      this.requestUpdate();
    });
  }

  override updated() {
    this.drawAmplitude();
    this.drawPhase();
    this.drawDoppler();
    this.drawPresence();
  }

  private drawAmplitude() {
    const canvas = this.renderRoot.querySelector<HTMLCanvasElement>('#amp-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    const w = canvas.width = canvas.offsetWidth;
    const h = canvas.height = canvas.offsetHeight;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#080c10';
    ctx.fillRect(0, 0, w, h);

    const csi = csiFrame.value;
    if (!csi?.csiMatrix) return;

    const matrix = csi.csiMatrix as {amp: number; phase: number}[][];
    const numAnt = matrix.length;
    const numSc = matrix[0].length;

    const colors = ['#3db4d4', '#f0a030', '#4ad0a0'];
    const barW = (w - 20) / numSc;

    // Draw per-antenna amplitude bars
    matrix.forEach((row, ant) => {
      const yBase = h * (ant + 1) / (numAnt + 1);
      const scale = h / (numAnt + 1) * 0.4;
      ctx.strokeStyle = colors[ant];
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      row.forEach((cell, sc) => {
        const x = 10 + sc * barW;
        const y = yBase - cell.amp * scale * 30;
        sc === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      });
      ctx.stroke();

      // Antenna label
      ctx.fillStyle = colors[ant];
      ctx.font = '8px JetBrains Mono, monospace';
      ctx.fillText(`Ant${ant + 1}`, 2, yBase - 2);
    });

    // Frequency axis labels
    ctx.fillStyle = 'rgba(79,96,112,0.7)';
    ctx.font = '8px JetBrains Mono, monospace';
    ctx.fillText('2412 MHz', 8, h - 4);
    ctx.fillText('2472 MHz', w - 55, h - 4);
    ctx.fillText('CH6', w / 2 - 10, h - 4);
  }

  private drawPhase() {
    const canvas = this.renderRoot.querySelector<HTMLCanvasElement>('#phase-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    const w = canvas.width = canvas.offsetWidth;
    const h = canvas.height = canvas.offsetHeight;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#080c10';
    ctx.fillRect(0, 0, w, h);

    const csi = csiFrame.value;
    if (!csi?.csiMatrix) return;

    const matrix = csi.csiMatrix as {amp: number; phase: number}[][];
    const numSc = matrix[0].length;
    const colors = ['#3db4d4', '#f0a030', '#4ad0a0'];

    // Phase circle display (constellation)
    const cx = w / 2, cy = h / 2;
    const R = Math.min(w, h) * 0.4;

    // Draw unit circle
    ctx.strokeStyle = 'rgba(100,140,200,0.15)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.stroke();

    // Axes
    ctx.strokeStyle = 'rgba(100,140,200,0.1)';
    ctx.beginPath();
    ctx.moveTo(cx - R, cy); ctx.lineTo(cx + R, cy);
    ctx.moveTo(cx, cy - R); ctx.lineTo(cx, cy + R);
    ctx.stroke();

    // Plot phase points per antenna per subcarrier
    matrix.forEach((row, ant) => {
      ctx.fillStyle = colors[ant] + '80';
      row.forEach((cell) => {
        const x = cx + Math.cos(cell.phase) * R * cell.amp * 40;
        const y = cy + Math.sin(cell.phase) * R * cell.amp * 40;
        ctx.beginPath();
        ctx.arc(Math.max(4, Math.min(w-4, x)), Math.max(4, Math.min(h-4, y)), 2.5, 0, Math.PI * 2);
        ctx.fill();
      });
    });

    ctx.fillStyle = 'rgba(79,96,112,0.7)';
    ctx.font = '8px JetBrains Mono, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('Phase Constellation', cx, h - 5);
    ctx.textAlign = 'left';
  }

  private drawDoppler() {
    const canvas = this.renderRoot.querySelector<HTMLCanvasElement>('#doppler-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    const w = canvas.width = canvas.offsetWidth;
    const h = canvas.height = canvas.offsetHeight;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#080c10';
    ctx.fillRect(0, 0, w, h);

    const csi = csiFrame.value;
    if (!csi) return;

    // Simulate Doppler spectrum: heartbeat peak at ~1.2 Hz
    const t = Date.now() / 1000;
    ctx.strokeStyle = 'oklch(0.78 0.14 195)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();

    for (let px = 0; px < w; px++) {
      const f = (px / w - 0.5) * 10; // -5 to +5 Hz
      // Heartbeat Doppler peak
      const heartPeak = 0.6 / (1 + ((f - 1.2) / 0.15) ** 2);
      const breathPeak = 0.3 / (1 + ((f - 0.25) / 0.08) ** 2);
      const noise = 0.05 * (Math.random());
      const signal = heartPeak + breathPeak + noise;
      const y = h - (h * 0.85) * signal - h * 0.05;
      px === 0 ? ctx.moveTo(px, y) : ctx.lineTo(px, y);
    }
    ctx.stroke();

    // Fill
    ctx.fillStyle = 'oklch(0.78 0.14 195 / 0.1)';
    ctx.fill();

    // Labels
    ctx.fillStyle = 'rgba(79,96,112,0.8)';
    ctx.font = '8px JetBrains Mono, monospace';
    ctx.fillText('0.25 Hz (BR)', w * 0.375, 12);
    ctx.fillText('1.2 Hz (HR)', w * 0.62, 12);
    ctx.fillText('Doppler Spectrum', w / 2 - 40, h - 5);

    // Frequency annotations
    ctx.strokeStyle = 'oklch(0.78 0.18 55 / 0.3)';
    ctx.lineWidth = 0.8;
    ctx.setLineDash([2, 3]);
    // Heartbeat line
    ctx.beginPath();
    ctx.moveTo(w * 0.62, 0); ctx.lineTo(w * 0.62, h - 15);
    ctx.stroke();
    // Breath line
    ctx.beginPath();
    ctx.moveTo(w * 0.375, 0); ctx.lineTo(w * 0.375, h - 15);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  private drawPresence() {
    const canvas = this.renderRoot.querySelector<HTMLCanvasElement>('#presence-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    const w = canvas.width = canvas.offsetWidth;
    const h = canvas.height = canvas.offsetHeight;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#080c10';
    ctx.fillRect(0, 0, w, h);

    const pc = personCount.value;
    const t = Date.now() / 1000;

    // Room layout (top view)
    // Outer walls
    const mx = 30, my = 30, mw = w - 60, mh = h - 60;
    ctx.strokeStyle = 'rgba(100,140,200,0.3)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(mx, my, mw, mh);

    // Grid
    ctx.strokeStyle = 'rgba(100,140,200,0.06)';
    ctx.lineWidth = 0.5;
    for (let x = mx; x < mx + mw; x += 20) {
      ctx.beginPath(); ctx.moveTo(x, my); ctx.lineTo(x, my + mh); ctx.stroke();
    }
    for (let y = my; y < my + mh; y += 20) {
      ctx.beginPath(); ctx.moveTo(mx, y); ctx.lineTo(mx + mw, y); ctx.stroke();
    }

    // Sensor positions
    const sensors = [
      { x: mx + 5, y: my + 5, label: 'S1' },
      { x: mx + mw - 5, y: my + 5, label: 'S2' },
      { x: mx + mw / 2, y: my + mh - 5, label: 'S3' },
    ];
    sensors.forEach(s => {
      ctx.fillStyle = 'oklch(0.78 0.14 195)';
      ctx.beginPath();
      ctx.arc(s.x, s.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowColor = 'oklch(0.78 0.14 195)';
      ctx.shadowBlur = 8;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(79,96,112,0.8)';
      ctx.font = '8px JetBrains Mono, monospace';
      ctx.fillText(s.label, s.x + 5, s.y + 3);
    });

    if (pc > 0) {
      // Person location heatmap
      const px = mx + mw * (0.5 + 0.05 * Math.sin(0.3 * t));
      const py = my + mh * (0.45 + 0.03 * Math.cos(0.2 * t));

      // Heatmap glow
      const grad = ctx.createRadialGradient(px, py, 0, px, py, 35);
      grad.addColorStop(0, 'oklch(0.78 0.18 55 / 0.5)');
      grad.addColorStop(0.5, 'oklch(0.78 0.18 55 / 0.2)');
      grad.addColorStop(1, 'oklch(0.78 0.18 55 / 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(px, py, 35, 0, Math.PI * 2);
      ctx.fill();

      // Person dot
      ctx.fillStyle = 'oklch(0.78 0.18 55)';
      ctx.shadowColor = 'oklch(0.78 0.18 55)';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(px, py, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      // Ranging lines to sensors
      sensors.forEach(s => {
        const dist = Math.sqrt((px - s.x) ** 2 + (py - s.y) ** 2);
        ctx.strokeStyle = `rgba(240,160,48,${Math.max(0.1, 0.5 - dist/300)})`;
        ctx.lineWidth = 0.8;
        ctx.setLineDash([3, 4]);
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(px, py);
        ctx.stroke();
        ctx.setLineDash([]);
      });

      // Label
      ctx.fillStyle = 'oklch(0.78 0.18 55)';
      ctx.font = '9px JetBrains Mono, monospace';
      ctx.fillText('DETECTED', px - 28, py - 14);
    } else {
      ctx.fillStyle = 'rgba(47,64,80,0.5)';
      ctx.font = '11px Inter, system-ui';
      ctx.textAlign = 'center';
      ctx.fillText('Zone Empty', w / 2, h / 2);
      ctx.textAlign = 'left';
    }

    // Labels
    ctx.fillStyle = 'rgba(79,96,112,0.6)';
    ctx.font = '8px JetBrains Mono, monospace';
    ctx.fillText('ROOM TOP-VIEW', mx + 4, my + 14);
  }

  override render() {
    const csi = csiFrame.value;
    const pc = personCount.value;
    const v = vitals.value;

    return html`
      <!-- Amplitude spectrum -->
      <div class="panel">
        <div class="panel-header">
          <div class="dot cyan"></div>
          <span class="panel-title">CSI Amplitude — 3×52 Subcarriers</span>
        </div>
        <canvas id="amp-canvas"></canvas>
      </div>

      <!-- Phase constellation -->
      <div class="panel">
        <div class="panel-header">
          <div class="dot amber"></div>
          <span class="panel-title">Phase Constellation</span>
        </div>
        <canvas id="phase-canvas"></canvas>
      </div>

      <!-- Doppler spectrum -->
      <div class="panel">
        <div class="panel-header">
          <div class="dot mint"></div>
          <span class="panel-title">Doppler Spectrum — Vital Signs</span>
        </div>
        <canvas id="doppler-canvas"></canvas>
        <div class="overlay-stats">
          <div class="mini-stat">
            <div class="k">HR</div>
            <div class="v amber">${v.heartRate.toFixed(0)} BPM</div>
          </div>
          <div class="mini-stat">
            <div class="k">BR</div>
            <div class="v mint">${v.breathRate.toFixed(0)} /min</div>
          </div>
        </div>
      </div>

      <!-- Presence / localization -->
      <div class="panel">
        <div class="panel-header">
          <div class="dot rose"></div>
          <span class="panel-title">Presence Localization</span>
          ${pc > 0 ? html`<span class="chip green" style="margin-left:auto;font-size:8.5px;padding:1px 6px">DETECTED</span>` : ''}
        </div>
        <canvas id="presence-canvas"></canvas>
        ${pc > 0 ? html`
          <div class="person-badge">
            👤 ${pc} · ${(reIdentScore.value * 100).toFixed(0)}%
          </div>
        ` : ''}
      </div>
    `;
  }
}
