/**
 * GhostGrid Fusion Panel - Main command view combining all sensor modalities
 */
import { LitElement, html, css } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { effect } from '@preact/signals-core';
import {
  vitals, personCount, reIdentScore, lastBMag, lastSNR,
  personPose, wsConnected, fusionConfidence, simTick, csiFrame, sarFrame
} from '../store/appStore';

@customElement('gg-fusion-panel')
export class GGFusionPanel extends LitElement {
  @state() private poseCanvas: HTMLCanvasElement | null = null;
  @state() private heatmapData: number[][] = [];

  static styles = css`
    :host {
      display: grid;
      grid-template-columns: 1fr 280px;
      grid-template-rows: 1fr 1fr;
      gap: 1px;
      height: 100%;
      background: var(--line);
    }

    .panel {
      background: var(--bg-1);
      position: relative;
      overflow: hidden;
    }

    .panel-header {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 10px 14px;
      border-bottom: 1px solid var(--line);
      background: var(--bg-1);
    }

    .panel-title {
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--ink-3);
    }

    .dot {
      width: 6px; height: 6px;
      border-radius: 50%;
      flex-shrink: 0;
    }
    .dot.amber { background: var(--accent); }
    .dot.cyan { background: var(--accent-2); }
    .dot.mint { background: var(--accent-4); }
    .dot.rose { background: var(--accent-3); }

    .panel-body {
      padding: 12px;
      height: calc(100% - 41px);
      overflow: hidden;
      position: relative;
    }

    /* Pose estimation visualization */
    .pose-stage {
      width: 100%;
      height: 100%;
      position: relative;
    }

    canvas {
      width: 100%;
      height: 100%;
      display: block;
    }

    /* Signal grid (span row) */
    .span-col {
      grid-row: 1 / 3;
      grid-column: 2;
    }

    /* Metric rows */
    .metric-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }

    .metric-card {
      background: var(--bg-2);
      border: 1px solid var(--line);
      border-radius: var(--radius-sm);
      padding: 10px 12px;
    }

    .metric-card .lbl {
      font-size: 9px;
      text-transform: uppercase;
      letter-spacing: 0.07em;
      color: var(--ink-3);
      font-weight: 600;
    }

    .metric-card .big-val {
      font-family: var(--mono);
      font-size: 22px;
      font-weight: 700;
      margin-top: 2px;
      line-height: 1;
    }

    .metric-card .unit {
      font-size: 10px;
      color: var(--ink-3);
      font-family: var(--mono);
    }

    .metric-card.amber .big-val { color: var(--accent); }
    .metric-card.cyan .big-val { color: var(--accent-2); }
    .metric-card.mint .big-val { color: var(--accent-4); }
    .metric-card.violet .big-val { color: var(--accent-5); }

    /* Confidence meter */
    .conf-bar-wrap {
      margin-top: 8px;
    }
    .conf-bar-track {
      height: 4px;
      background: var(--bg-3);
      border-radius: 9999px;
      overflow: hidden;
    }
    .conf-bar-fill {
      height: 100%;
      border-radius: 9999px;
      background: linear-gradient(90deg, var(--accent), var(--accent-4));
      transition: width 0.5s ease;
    }
    .conf-label {
      display: flex;
      justify-content: space-between;
      font-size: 9px;
      color: var(--ink-3);
      margin-top: 3px;
    }

    /* Person card */
    .person-card {
      background: var(--bg-2);
      border: 1px solid var(--line-2);
      border-radius: var(--radius-sm);
      padding: 10px 12px;
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .person-avatar {
      width: 36px;
      height: 36px;
      border-radius: 50%;
      background: oklch(0.78 0.14 195 / 0.15);
      border: 1.5px solid oklch(0.78 0.14 195 / 0.4);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 18px;
    }

    .person-info {
      flex: 1;
    }

    .person-id {
      font-family: var(--mono);
      font-size: 11px;
      font-weight: 600;
      color: var(--accent-2);
    }

    .person-status {
      font-size: 10px;
      color: var(--ink-3);
      margin-top: 2px;
    }

    .re-id-badge {
      font-family: var(--mono);
      font-size: 11px;
      font-weight: 700;
      color: var(--accent-4);
      padding: 3px 8px;
      background: oklch(0.76 0.16 145 / 0.15);
      border: 1px solid oklch(0.76 0.16 145 / 0.3);
      border-radius: var(--radius-sm);
    }

    /* Activity timeline */
    .timeline {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .timeline-item {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 10.5px;
    }
    .timeline-dot {
      width: 7px; height: 7px;
      border-radius: 50%;
      flex-shrink: 0;
    }
    .timeline-time {
      font-family: var(--mono);
      font-size: 9px;
      color: var(--ink-3);
      min-width: 55px;
    }
    .timeline-msg { color: var(--ink-2); }

    /* Grid background */
    .bg-grid {
      position: absolute;
      inset: 0;
      background-image:
        linear-gradient(var(--grid) 1px, transparent 1px),
        linear-gradient(90deg, var(--grid) 1px, transparent 1px);
      background-size: 24px 24px;
      pointer-events: none;
    }

    /* No signal overlay */
    .no-signal {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 8px;
      color: var(--ink-4);
    }
    .no-signal .icon { font-size: 28px; opacity: 0.4; }
    .no-signal .msg { font-size: 11px; }
  `;

  private poseCtx: CanvasRenderingContext2D | null = null;
  private heatmapCtx: CanvasRenderingContext2D | null = null;
  private events: Array<{ts: number; msg: string; color: string}> = [];

  override connectedCallback() {
    super.connectedCallback();
    effect(() => {
      vitals.value; personCount.value; reIdentScore.value; lastBMag.value;
      lastSNR.value; personPose.value; wsConnected.value;
      fusionConfidence.value; simTick.value; csiFrame.value; sarFrame.value;
      this.requestUpdate();
    });

    // Generate some event log
    setInterval(() => {
      const pc = personCount.value;
      if (pc > 0 && Math.random() < 0.1) {
        this.events.unshift({
          ts: Date.now(),
          msg: `Person detected · HR ${vitals.value.heartRate.toFixed(0)} BPM`,
          color: 'var(--accent-2)'
        });
        if (this.events.length > 8) this.events.pop();
        this.requestUpdate();
      }
    }, 2000);
  }

  override updated() {
    this.drawPose();
    this.drawHeatmap();
  }

  private drawPose() {
    const canvas = this.renderRoot.querySelector<HTMLCanvasElement>('#pose-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    const w = canvas.width = canvas.offsetWidth;
    const h = canvas.height = canvas.offsetHeight;
    ctx.clearRect(0, 0, w, h);

    // Dark background
    ctx.fillStyle = '#080c10';
    ctx.fillRect(0, 0, w, h);

    // Grid
    ctx.strokeStyle = 'rgba(100,140,200,0.06)';
    ctx.lineWidth = 0.5;
    for (let x = 0; x < w; x += 24) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (let y = 0; y < h; y += 24) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }

    const pose = personPose.value;
    const pc = personCount.value;

    if (!pc || !pose || pose.length === 0) {
      // No person
      ctx.fillStyle = 'rgba(79,96,112,0.5)';
      ctx.font = '11px Inter, system-ui';
      ctx.textAlign = 'center';
      ctx.fillText('Awaiting signal...', w / 2, h / 2);
      return;
    }

    // Draw skeleton
    const kps: Record<string, {x:number,y:number,conf:number}> = {};
    pose.forEach((kp: any) => {
      kps[kp.name] = { x: kp.x * w, y: kp.y * h, conf: kp.conf };
    });

    const connections = [
      ['nose', 'left_shoulder'], ['nose', 'right_shoulder'],
      ['left_shoulder', 'right_shoulder'],
      ['left_shoulder', 'left_hip'], ['right_shoulder', 'right_hip'],
      ['left_hip', 'right_hip'],
      ['left_hip', 'left_knee'], ['right_hip', 'right_knee'],
    ];

    // Draw limb connections
    ctx.lineWidth = 2.5;
    connections.forEach(([a, b]) => {
      if (!kps[a] || !kps[b]) return;
      const conf = (kps[a].conf + kps[b].conf) / 2;
      ctx.globalAlpha = conf;
      const grad = ctx.createLinearGradient(kps[a].x, kps[a].y, kps[b].x, kps[b].y);
      grad.addColorStop(0, 'oklch(0.78 0.14 195)');
      grad.addColorStop(1, 'oklch(0.76 0.16 145)');
      ctx.strokeStyle = grad;
      ctx.beginPath();
      ctx.moveTo(kps[a].x, kps[a].y);
      ctx.lineTo(kps[b].x, kps[b].y);
      ctx.stroke();
    });

    // Draw keypoints
    ctx.globalAlpha = 1;
    Object.entries(kps).forEach(([name, kp]) => {
      ctx.beginPath();
      ctx.arc(kp.x, kp.y, name === 'nose' ? 5 : 4, 0, Math.PI * 2);
      ctx.fillStyle = name === 'nose' ? 'oklch(0.78 0.18 55)' : 'oklch(0.78 0.14 195)';
      ctx.fill();
      // Glow
      ctx.shadowColor = ctx.fillStyle;
      ctx.shadowBlur = 8;
      ctx.fill();
      ctx.shadowBlur = 0;
    });

    // Breath animation ring around torso center
    const torsoX = w * 0.5;
    const torsoY = h * 0.48;
    const breathScale = 1 + 0.08 * Math.sin(Date.now() / 1000 * Math.PI * 0.5);
    ctx.globalAlpha = 0.2;
    ctx.strokeStyle = 'oklch(0.76 0.16 145)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(torsoX, torsoY, 40 * breathScale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  private drawHeatmap() {
    const canvas = this.renderRoot.querySelector<HTMLCanvasElement>('#heatmap-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    const w = canvas.width = canvas.offsetWidth;
    const h = canvas.height = canvas.offsetHeight;
    ctx.clearRect(0, 0, w, h);

    // Dark background
    ctx.fillStyle = '#080c10';
    ctx.fillRect(0, 0, w, h);

    // Generate CSI heatmap from amplitude data
    const csi = csiFrame.value;
    if (!csi?.csiMatrix) return;

    const matrix = csi.csiMatrix as {amp: number; phase: number}[][];
    const rows = matrix.length; // antennas
    const cols = matrix[0].length; // subcarriers

    const cellW = w / cols;
    const cellH = h / rows;

    // Find range
    let minAmp = Infinity, maxAmp = -Infinity;
    matrix.forEach(row => row.forEach(c => {
      minAmp = Math.min(minAmp, c.amp);
      maxAmp = Math.max(maxAmp, c.amp);
    }));

    matrix.forEach((row, ri) => {
      row.forEach((cell, ci) => {
        const norm = (cell.amp - minAmp) / (maxAmp - minAmp + 1e-10);
        // Color: dark → amber → cyan
        let r, g, b;
        if (norm < 0.5) {
          r = 20 + norm * 2 * (240 - 20);
          g = 30 + norm * 2 * (140 - 30);
          b = 20;
        } else {
          const t = (norm - 0.5) * 2;
          r = 240 - t * (240 - 20);
          g = 140 + t * (200 - 140);
          b = 20 + t * (220 - 20);
        }
        ctx.fillStyle = `rgb(${r|0},${g|0},${b|0})`;
        ctx.fillRect(ci * cellW, ri * cellH, cellW + 0.5, cellH + 0.5);
      });
    });

    // Axes labels
    ctx.fillStyle = 'rgba(139,155,180,0.7)';
    ctx.font = '8px JetBrains Mono, monospace';
    ctx.fillText('Ant 1', 2, cellH * 0.8);
    ctx.fillText('Ant 2', 2, cellH * 1.8);
    ctx.fillText('Ant 3', 2, cellH * 2.8);
    ctx.fillStyle = 'rgba(139,155,180,0.5)';
    ctx.fillText('2.4 GHz · 52 subcarriers', w / 2 - 50, h - 3);
  }

  private formatTs(ts: number): string {
    const d = new Date(ts);
    return d.toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  override render() {
    const v = vitals.value;
    const pc = personCount.value;
    const reid = reIdentScore.value;
    const conf = fusionConfidence.value;
    const connected = wsConnected.value;

    return html`
      <!-- Top-left: Pose estimation -->
      <div class="panel" style="grid-row:1;grid-column:1">
        <div class="panel-header">
          <div class="dot cyan"></div>
          <span class="panel-title">Pose Estimation — DensePose Fusion</span>
          ${pc > 0 ? html`<span class="chip green" style="margin-left:auto;font-size:9px;padding:2px 7px">LIVE</span>` : ''}
        </div>
        <div class="panel-body" style="padding:0">
          <canvas id="pose-canvas" style="width:100%;height:100%"></canvas>
        </div>
      </div>

      <!-- Bottom-left: CSI Heatmap -->
      <div class="panel" style="grid-row:2;grid-column:1">
        <div class="panel-header">
          <div class="dot amber"></div>
          <span class="panel-title">CSI Amplitude Heatmap — 802.11n</span>
        </div>
        <div class="panel-body" style="padding:0">
          <canvas id="heatmap-canvas" style="width:100%;height:100%"></canvas>
        </div>
      </div>

      <!-- Right column (spans both rows): Intelligence panel -->
      <div class="panel span-col">
        <div class="panel-header">
          <div class="dot mint"></div>
          <span class="panel-title">Fusion Intelligence</span>
        </div>
        <div class="panel-body" style="display:flex;flex-direction:column;gap:10px;overflow-y:auto">
          
          <!-- Vitals metrics -->
          <div class="metric-grid">
            <div class="metric-card amber">
              <div class="lbl">Heart Rate</div>
              <div class="big-val">${v.heartRate.toFixed(0)}<span class="unit"> BPM</span></div>
            </div>
            <div class="metric-card cyan">
              <div class="lbl">Resp. Rate</div>
              <div class="big-val">${v.breathRate.toFixed(0)}<span class="unit"> /min</span></div>
            </div>
            <div class="metric-card mint">
              <div class="lbl">P(alive)</div>
              <div class="big-val">${(v.pAlive * 100).toFixed(1)}<span class="unit">%</span></div>
            </div>
            <div class="metric-card violet">
              <div class="lbl">Re-ID Score</div>
              <div class="big-val">${pc > 0 ? (reid * 100).toFixed(0) : '—'}<span class="unit">${pc > 0 ? '%' : ''}</span></div>
            </div>
          </div>

          <!-- Fusion confidence bar -->
          <div>
            <div class="lbl" style="margin-bottom:4px">Fusion Confidence</div>
            <div class="conf-bar-wrap">
              <div class="conf-bar-track">
                <div class="conf-bar-fill" style="width:${(conf * 100).toFixed(0)}%"></div>
              </div>
              <div class="conf-label">
                <span>NV-sensor + CSI + SAR</span>
                <span style="color:var(--accent-4);font-family:var(--mono)">${(conf * 100).toFixed(0)}%</span>
              </div>
            </div>
          </div>

          <!-- Person detection card -->
          ${pc > 0 ? html`
            <div class="person-card">
              <div class="person-avatar">👤</div>
              <div class="person-info">
                <div class="person-id">BIO-A7F3E2</div>
                <div class="person-status">Stationary · Zone A</div>
              </div>
              <div class="re-id-badge">${(reid * 100).toFixed(0)}%</div>
            </div>
          ` : html`
            <div class="person-card" style="opacity:0.5">
              <div class="person-avatar" style="filter:grayscale(1)">👤</div>
              <div class="person-info">
                <div class="person-id" style="color:var(--ink-3)">No Detection</div>
                <div class="person-status">Zone empty</div>
              </div>
            </div>
          `}

          <!-- Detection timeline -->
          <div>
            <div class="lbl" style="margin-bottom:6px">Detection Log</div>
            <div class="timeline">
              ${this.events.length === 0 ? html`
                <div style="font-size:10px;color:var(--ink-4)">No recent events</div>
              ` : this.events.map(ev => html`
                <div class="timeline-item">
                  <div class="timeline-dot" style="background:${ev.color}"></div>
                  <span class="timeline-time">${this.formatTs(ev.ts)}</span>
                  <span class="timeline-msg">${ev.msg}</span>
                </div>
              `)}
            </div>
          </div>

          <!-- SAR summary -->
          ${sarFrame.value ? html`
            <div style="border-top:1px solid var(--line);padding-top:10px">
              <div class="lbl" style="margin-bottom:6px">SAR Intelligence</div>
              ${sarFrame.value.targets?.slice(0, 2).map((t: any) => html`
                <div style="display:flex;justify-content:space-between;font-size:10.5px;margin-bottom:4px">
                  <span style="color:var(--ink-2)">${t.name}</span>
                  <span style="font-family:var(--mono);color:${t.deformation?.alert ? 'var(--danger)' : 'var(--accent-4)'}">
                    ${t.deformation?.los?.toFixed(1)} mm
                  </span>
                </div>
              `)}
            </div>
          ` : ''}

          <!-- Connection status -->
          <div style="margin-top:auto;padding-top:10px;border-top:1px solid var(--line)">
            <div style="display:flex;justify-content:space-between;font-size:10px;color:var(--ink-3)">
              <span>Backend</span>
              <span style="color:${connected ? 'var(--accent-4)' : 'var(--danger)'}">
                ${connected ? '● LIVE' : '○ OFFLINE'}
              </span>
            </div>
          </div>
        </div>
      </div>
    `;
  }
}
