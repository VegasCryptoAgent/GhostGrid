/**
 * GhostGrid SAR/Satellite Panel - Sentinel-1 and RF Intelligence
 */
import { LitElement, html, css } from 'lit';
import { customElement } from 'lit/decorators.js';
import { effect } from '@preact/signals-core';
import { sarFrame, sarTargets, rfEmitters } from '../store/appStore';

@customElement('gg-sar-panel')
export class GGSARPanel extends LitElement {
  static styles = css`
    :host {
      display: grid;
      grid-template-columns: 1fr 320px;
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
    }

    .panel-header {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 12px;
      border-bottom: 1px solid var(--line);
      flex-shrink: 0;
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

    canvas { flex: 1; display: block; width: 100%; min-height: 0; }

    /* Right panel (spans rows) */
    .span-col {
      grid-row: 1 / 3;
      grid-column: 2;
    }

    .info-body {
      flex: 1;
      overflow-y: auto;
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .section-title {
      font-size: 9px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--ink-3);
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .section-title::after { content: ''; flex: 1; height: 1px; background: var(--line); }

    .target-row {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px;
      background: var(--bg-2);
      border: 1px solid var(--line);
      border-radius: var(--radius-sm);
    }

    .target-name { font-size: 10.5px; color: var(--ink-2); flex: 1; }

    .deform-val {
      font-family: var(--mono);
      font-size: 11px;
      font-weight: 700;
    }

    .deform-val.ok { color: var(--accent-4); }
    .deform-val.warn { color: var(--accent); }
    .deform-val.alert { color: var(--danger); }

    .alert-chip {
      font-size: 8px;
      font-weight: 700;
      padding: 1px 5px;
      border-radius: 9999px;
      background: oklch(0.68 0.22 25 / 0.15);
      color: var(--danger);
      border: 1px solid oklch(0.68 0.22 25 / 0.3);
    }

    .kv { display: flex; justify-content: space-between; font-size: 10.5px; padding: 2px 0; }
    .kv .k { color: var(--ink-3); }
    .kv .v { font-family: var(--mono); color: var(--ink-2); font-size: 10.5px; }

    .emitter-mini {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 8px;
      background: var(--bg-2);
      border: 1px solid var(--line);
      border-radius: var(--radius-sm);
    }

    .emit-type {
      font-size: 9px;
      color: var(--accent-3);
      font-weight: 700;
      text-transform: uppercase;
      min-width: 65px;
    }

    .emit-freq {
      font-family: var(--mono);
      font-size: 10px;
      color: var(--ink-2);
      flex: 1;
    }

    .emit-conf {
      font-family: var(--mono);
      font-size: 10px;
      color: var(--accent-4);
    }
  `;

  override connectedCallback() {
    super.connectedCallback();
    effect(() => {
      sarFrame.value; sarTargets.value; rfEmitters.value;
      this.requestUpdate();
    });
  }

  override updated() {
    this.drawSARMap();
    this.drawDeformationChart();
  }

  private drawSARMap() {
    const canvas = this.renderRoot.querySelector<HTMLCanvasElement>('#sar-map');
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    const w = canvas.width = canvas.offsetWidth;
    const h = canvas.height = canvas.offsetHeight;
    ctx.clearRect(0, 0, w, h);

    const t = Date.now() / 1000;

    // Dark ocean background
    ctx.fillStyle = '#050810';
    ctx.fillRect(0, 0, w, h);

    // Simulate SAR backscatter / terrain
    // Land mass
    ctx.fillStyle = '#0d1520';
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.55, w * 0.38, h * 0.35, 0.3, 0, Math.PI * 2);
    ctx.fill();

    // City grid areas (higher backscatter)
    const cities = [
      { x: w * 0.45, y: h * 0.45, r: 30, brightness: 0.6 },
      { x: w * 0.58, y: h * 0.55, r: 20, brightness: 0.5 },
      { x: w * 0.38, y: h * 0.6, r: 18, brightness: 0.45 },
    ];

    cities.forEach(c => {
      const grad = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, c.r);
      grad.addColorStop(0, `rgba(100,160,220,${c.brightness})`);
      grad.addColorStop(0.5, `rgba(60,100,160,${c.brightness * 0.5})`);
      grad.addColorStop(1, 'transparent');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
      ctx.fill();
    });

    // Bridge targets
    const targets = sarFrame.value?.targets ?? sarTargets.value;
    const targetPositions = [
      { t: targets?.[0], px: w * 0.42, py: h * 0.38 },
      { t: targets?.[1], px: w * 0.55, py: h * 0.45 },
    ];

    targetPositions.forEach(({ t, px, py }) => {
      if (!t) return;
      const alert = t.deformation?.alert;
      const color = alert ? '#d43b3b' : '#3db4d4';

      // Pulsing ring
      const pulse = 0.5 + 0.5 * Math.sin(Date.now() / 600);
      ctx.strokeStyle = color;
      ctx.lineWidth = alert ? 1.5 : 1;
      ctx.globalAlpha = alert ? 0.7 + 0.3 * pulse : 0.5;
      ctx.beginPath();
      ctx.arc(px, py, 8 + (alert ? 3 * pulse : 0), 0, Math.PI * 2);
      ctx.stroke();

      // Center dot
      ctx.globalAlpha = 1;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(px, py, 3.5, 0, Math.PI * 2);
      ctx.fill();

      // Label
      ctx.fillStyle = color;
      ctx.font = '8px JetBrains Mono, monospace';
      ctx.fillText(t.name?.split(' ').pop() ?? '', px + 10, py + 3);
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.fillText(`${t.deformation?.los?.toFixed(1)} mm`, px + 10, py + 13);
    });

    // RF emitters
    rfEmitters.value.forEach((e: any) => {
      // Map lat/lon to canvas (rough approximation around SF Bay)
      const ex = w * 0.5 + (e.lon - (-122.08)) * 300;
      const ey = h * 0.5 - (e.lat - 37.42) * 300;
      if (ex < 0 || ex > w || ey < 0 || ey > h) return;

      ctx.fillStyle = 'oklch(0.72 0.18 330)';
      ctx.shadowColor = 'oklch(0.72 0.18 330)';
      ctx.shadowBlur = 6;
      ctx.beginPath();
      ctx.arc(ex, ey, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      // Ripple
      ctx.strokeStyle = 'oklch(0.72 0.18 330 / 0.4)';
      ctx.lineWidth = 0.8;
      const rippleR = (Date.now() / 30) % 30;
      ctx.beginPath();
      ctx.arc(ex, ey, rippleR, 0, Math.PI * 2);
      ctx.stroke();
    });

    // SAR swath overlay
    ctx.strokeStyle = 'rgba(78,120,180,0.2)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 6]);
    ctx.strokeRect(w * 0.1, h * 0.1, w * 0.8, h * 0.8);
    ctx.setLineDash([]);

    // Info overlay
    ctx.fillStyle = 'rgba(8,12,16,0.75)';
    ctx.fillRect(8, 8, 130, 38);
    ctx.strokeStyle = 'rgba(100,140,200,0.2)';
    ctx.lineWidth = 0.5;
    ctx.strokeRect(8, 8, 130, 38);
    ctx.fillStyle = 'rgba(79,96,112,0.9)';
    ctx.font = '8px JetBrains Mono, monospace';
    ctx.fillText('Sentinel-1A · C-band · VV', 12, 22);
    ctx.fillStyle = 'rgba(61,180,212,0.9)';
    ctx.fillText(new Date().toISOString().split('T')[0], 12, 38);
  }

  private drawDeformationChart() {
    const canvas = this.renderRoot.querySelector<HTMLCanvasElement>('#deform-chart');
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    const w = canvas.width = canvas.offsetWidth;
    const h = canvas.height = canvas.offsetHeight;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#080c10';
    ctx.fillRect(0, 0, w, h);

    const targets = sarFrame.value?.targets ?? [];
    if (targets.length === 0) return;

    const barH = (h - 20) / targets.length;
    const maxLOS = 20; // mm

    targets.forEach((t: any, i: number) => {
      const y = 10 + i * barH;
      const los = Math.abs(t.deformation?.los ?? 0);
      const barW = (los / maxLOS) * (w - 120);
      const alert = t.deformation?.alert;
      const color = alert ? '#d43b3b' : los > 5 ? '#f0a030' : '#4ad0a0';

      // Background bar
      ctx.fillStyle = 'rgba(100,140,200,0.06)';
      ctx.fillRect(90, y + 4, w - 120, barH - 12);

      // Value bar
      const grad = ctx.createLinearGradient(90, 0, 90 + barW, 0);
      grad.addColorStop(0, color + '90');
      grad.addColorStop(1, color);
      ctx.fillStyle = grad;
      ctx.fillRect(90, y + 4, barW, barH - 12);

      // Name
      ctx.fillStyle = 'rgba(139,155,180,0.9)';
      ctx.font = '8.5px Inter, system-ui';
      ctx.textAlign = 'right';
      ctx.fillText(t.name?.split(' ').slice(-2).join(' ') ?? t.id, 88, y + barH / 2 + 3);
      ctx.textAlign = 'left';

      // Value
      ctx.fillStyle = color;
      ctx.font = '9px JetBrains Mono, monospace';
      ctx.fillText(`${t.deformation?.los?.toFixed(2)} mm`, 90 + barW + 4, y + barH / 2 + 3);
    });

    // Axis
    ctx.fillStyle = 'rgba(79,96,112,0.5)';
    ctx.font = '8px JetBrains Mono, monospace';
    ctx.fillText('0', 90, h - 4);
    ctx.fillText('20mm', w - 38, h - 4);
  }

  private formatFreq(hz: number): string {
    if (hz >= 1e9) return (hz / 1e9).toFixed(2) + ' GHz';
    if (hz >= 1e6) return (hz / 1e6).toFixed(1) + ' MHz';
    return hz.toFixed(0) + ' Hz';
  }

  override render() {
    const sf = sarFrame.value;
    const emitters = rfEmitters.value;
    const targets = sf?.targets ?? [];

    return html`
      <!-- SAR map (top-left, spans) -->
      <div class="panel" style="grid-row:1;grid-column:1">
        <div class="panel-header">
          <div class="dot cyan"></div>
          <span class="panel-title">Sentinel-1 SAR Map — C-band InSAR</span>
        </div>
        <canvas id="sar-map"></canvas>
      </div>

      <!-- Deformation chart (bottom-left) -->
      <div class="panel" style="grid-row:2;grid-column:1">
        <div class="panel-header">
          <div class="dot amber"></div>
          <span class="panel-title">LOS Deformation — mm displacement</span>
        </div>
        <canvas id="deform-chart"></canvas>
      </div>

      <!-- Right panel -->
      <div class="panel span-col">
        <div class="panel-header">
          <div class="dot rose"></div>
          <span class="panel-title">SAR Intelligence</span>
        </div>
        <div class="info-body">

          <!-- Mission info -->
          <div>
            <div class="section-title">Mission</div>
            <div class="kv"><span class="k">Satellite</span><span class="v">${sf?.mission ?? 'Sentinel-1A'}</span></div>
            <div class="kv"><span class="k">Mode</span><span class="v">IW SLC</span></div>
            <div class="kv"><span class="k">Frequency</span><span class="v">5.405 GHz</span></div>
            <div class="kv"><span class="k">Polarization</span><span class="v">${sf?.polarization ?? 'VV+VH'}</span></div>
            <div class="kv"><span class="k">Inc. angle</span><span class="v">${sf?.incidenceAngle ?? 34.2}°</span></div>
            <div class="kv"><span class="k">Pass</span><span class="v">${sf?.pass ?? 'DESC_123'}</span></div>
          </div>

          <!-- Deformation targets -->
          <div>
            <div class="section-title">Deformation Monitoring</div>
            ${targets.map((t: any) => html`
              <div class="target-row">
                <div style="flex:1">
                  <div class="target-name">${t.name}</div>
                  <div style="font-size:9px;color:var(--ink-4);margin-top:2px">${t.type} · coh ${t.deformation?.coherence?.toFixed(3)}</div>
                </div>
                <div class="deform-val ${t.deformation?.alert ? 'alert' : Math.abs(t.deformation?.los ?? 0) > 5 ? 'warn' : 'ok'}">
                  ${t.deformation?.los?.toFixed(2)} mm
                </div>
                ${t.deformation?.alert ? html`<span class="alert-chip">ALERT</span>` : ''}
              </div>
            `)}
          </div>

          <!-- RF Emitters -->
          <div>
            <div class="section-title">RF Emitters (HawkEye-style)</div>
            ${emitters.map((e: any) => html`
              <div class="emitter-mini">
                <span class="emit-type">${e.type?.replace('_', ' ')}</span>
                <span class="emit-freq">${this.formatFreq(e.freq)}</span>
                <span class="emit-conf">${(e.confidence * 100).toFixed(0)}%</span>
              </div>
            `)}
            ${emitters.length === 0 ? html`<div style="font-size:10px;color:var(--ink-4)">Awaiting RF collection...</div>` : ''}
          </div>

          <!-- Data source link -->
          <div style="margin-top:auto;padding-top:8px;border-top:1px solid var(--line)">
            <div style="font-size:9px;color:var(--ink-4)">
              Data: Copernicus Open Access Hub
              <br/>Sentinel-1 · 6-day revisit · 250 km swath
            </div>
          </div>
        </div>
      </div>
    `;
  }
}
