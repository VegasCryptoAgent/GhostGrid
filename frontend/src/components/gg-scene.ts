/**
 * GhostGrid NV Sensor Scene Component
 * SVG canvas with draggable EM sources, NV diamond sensor, field lines, ODMR
 */
import { LitElement, html, css, svg } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { effect } from '@preact/signals-core';
import {
  lastBPt, lastBMag, fps, lastSNR, simRunning, toggleSim,
  cycleSpeed, simSpeed, scenePositions, lastFrame, odmrContrast
} from '../store/appStore';

interface SceneItem { id: string; x: number; y: number; color: string; name: string; type: string; }

@customElement('gg-scene')
export class GGScene extends LitElement {
  @state() private zoom = 1.0;
  @state() private layerVisible = { source: true, field: true, label: true };
  @state() private items: SceneItem[] = [
    { id: 'rebar', x: 740, y: 240, color: 'oklch(0.72 0.18 330)', name: 'rebar.steel', type: 'magnetic' },
    { id: 'heart', x: 220, y: 180, color: 'oklch(0.78 0.14 195)', name: 'heart_proxy', type: 'biological' },
    { id: 'mains', x: 180, y: 380, color: 'oklch(0.72 0.18 330)', name: 'mains_60Hz', type: 'electric' },
    { id: 'door', x: 800, y: 470, color: 'oklch(0.78 0.14 145)', name: 'door.steel', type: 'magnetic' },
  ];
  @state() private dragging: string | null = null;
  @state() private selected: string | null = null;
  private dragOffset = { dx: 0, dy: 0 };

  static styles = css`
    :host {
      display: block;
      height: 100%;
      width: 100%;
      background: radial-gradient(ellipse at 50% 30%, var(--bg-2) 0%, var(--bg-0) 70%);
      position: relative;
      overflow: hidden;
    }

    .grid {
      position: absolute;
      inset: 0;
      background-image:
        linear-gradient(var(--grid) 1px, transparent 1px),
        linear-gradient(90deg, var(--grid) 1px, transparent 1px);
      background-size: 32px 32px;
      pointer-events: none;
      mask-image: radial-gradient(ellipse at center, black 40%, transparent 100%);
    }

    svg { position: absolute; inset: 0; width: 100%; height: 100%; }

    /* Scene info cards */
    .stat-card {
      background: rgba(13, 17, 23, 0.75);
      backdrop-filter: blur(12px);
      border: 1px solid var(--line);
      border-radius: var(--radius-sm);
      padding: 8px 12px;
      min-width: 90px;
    }
    [data-theme="light"] .stat-card { background: rgba(255,255,255,0.9); }

    .stat-card .lbl {
      font-size: 9px;
      text-transform: uppercase;
      letter-spacing: 0.07em;
      color: var(--ink-3);
      font-weight: 600;
    }
    .stat-card .val {
      font-family: var(--mono);
      font-size: 15px;
      font-weight: 600;
      margin-top: 1px;
    }
    .stat-card .val.amber { color: var(--accent); }
    .stat-card .val.cyan { color: var(--accent-2); }
    .stat-card .val.mint { color: var(--accent-4); }

    .scene-readout {
      position: absolute;
      top: 14px;
      right: 14px;
      display: flex;
      gap: 8px;
      z-index: 5;
    }

    /* Toolbar */
    .scene-toolbar {
      position: absolute;
      top: 14px;
      left: 14px;
      display: flex;
      gap: 4px;
      z-index: 5;
      background: rgba(13, 17, 23, 0.85);
      backdrop-filter: blur(8px);
      border: 1px solid var(--line);
      border-radius: var(--radius-sm);
      padding: 4px;
    }
    [data-theme="light"] .scene-toolbar { background: rgba(255,255,255,0.9); }

    .scene-toolbar button {
      width: 28px;
      height: 28px;
      background: transparent;
      border: 1px solid transparent;
      border-radius: 5px;
      color: var(--ink-2);
      cursor: pointer;
      display: grid;
      place-items: center;
      font-size: 13px;
    }
    .scene-toolbar button:hover { background: var(--bg-2); color: var(--ink); }
    .scene-toolbar button.on { background: var(--bg-3); color: var(--accent); border-color: var(--line-2); }

    /* Sim controls */
    .sim-controls {
      position: absolute;
      bottom: 14px;
      right: 14px;
      display: flex;
      gap: 6px;
      align-items: center;
      background: rgba(13, 17, 23, 0.9);
      backdrop-filter: blur(12px);
      border: 1px solid var(--line-2);
      border-radius: 9999px;
      padding: 6px 12px;
      z-index: 5;
    }
    [data-theme="light"] .sim-controls { background: rgba(255,255,255,0.95); }

    .sim-controls .play {
      width: 30px; height: 30px;
      background: var(--accent);
      border: none;
      border-radius: 50%;
      color: #1a0f00;
      cursor: pointer;
      display: grid;
      place-items: center;
      font-size: 12px;
    }
    .sim-controls .play:hover { filter: brightness(1.1); }

    .sim-controls .speed-badge {
      font-family: var(--mono);
      font-size: 11px;
      color: var(--ink-2);
      cursor: pointer;
      padding: 0 4px;
    }
    .sim-controls .speed-badge:hover { color: var(--ink); }

    /* SVG elements */
    .field-line { stroke-dasharray: 4 6; }
    .field-line.anim { animation: dash-flow 4s linear infinite; }

    @keyframes dash-flow { to { stroke-dashoffset: -200; } }
    @keyframes crystal-spin {
      0% { transform: rotateY(0deg) rotateX(8deg); }
      100% { transform: rotateY(360deg) rotateX(8deg); }
    }

    .crystal { transform-origin: center; transform-box: fill-box; }
    .crystal.anim { animation: crystal-spin 12s linear infinite; }

    .label {
      font-family: var(--mono);
      font-size: 11px;
      fill: var(--ink-2);
      pointer-events: none;
    }

    .draggable { cursor: grab; }
    .draggable:hover { filter: brightness(1.2) drop-shadow(0 0 6px currentColor); }
    .draggable.dragging { cursor: grabbing; filter: brightness(1.3) drop-shadow(0 0 10px currentColor); }

    /* ODMR mini-chart */
    .odmr-card {
      position: absolute;
      bottom: 14px;
      left: 14px;
      background: rgba(13,17,23,0.85);
      backdrop-filter: blur(12px);
      border: 1px solid var(--line);
      border-radius: var(--radius-sm);
      padding: 8px;
      z-index: 5;
      width: 180px;
    }
    [data-theme="light"] .odmr-card { background: rgba(255,255,255,0.9); }
    .odmr-card .lbl { font-size: 9px; text-transform: uppercase; letter-spacing: 0.07em; color: var(--ink-3); font-weight: 600; margin-bottom: 4px; }
    .odmr-card canvas { width: 100%; height: 60px; display: block; }
  `;

  private odmrCanvas: HTMLCanvasElement | null = null;
  private odmrHistory: number[] = [];

  override connectedCallback() {
    super.connectedCallback();
    if (scenePositions.value.length > 0) {
      this.items = this.items.map(it => {
        const saved = scenePositions.value.find(p => p.id === it.id);
        return saved ? { ...it, x: saved.x, y: saved.y } : it;
      });
    }
    effect(() => {
      lastBPt.value; lastBMag.value; fps.value; lastSNR.value;
      simRunning.value; simSpeed.value; lastFrame.value; odmrContrast.value;
      this.requestUpdate();
    });
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
  }

  override updated() {
    this.drawODMR();
  }

  private drawODMR() {
    const canvas = this.renderRoot.querySelector<HTMLCanvasElement>('#odmr-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    const w = canvas.width = canvas.offsetWidth;
    const h = canvas.height = 60;
    ctx.clearRect(0, 0, w, h);

    // Background gradient
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#0d1117');
    bg.addColorStop(1, '#080c10');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // ODMR spectrum: dip at zero-field splitting (~2870 MHz center)
    const contrast = odmrContrast.value;
    const bMag = lastBMag.value;
    const zeeman = bMag * 28e3; // Hz/nT for NV (28 GHz/T)

    ctx.beginPath();
    ctx.strokeStyle = 'oklch(0.78 0.18 55 / 0.9)';
    ctx.lineWidth = 1.5;

    for (let px = 0; px < w; px++) {
      const freq = (px / w - 0.5) * 4; // ±2 MHz from center (normalized)
      // Two Lorentzian dips split by Zeeman (ms = -1 and ms = +1)
      const split = zeeman / 2e6; // normalized
      const lo1 = 1 - contrast / (1 + (freq + split) ** 2 * 25);
      const lo2 = 1 - contrast / (1 + (freq - split) ** 2 * 25);
      const signal = (lo1 + lo2) / 2;
      const y = h * (1 - signal * 0.8 - 0.1);
      px === 0 ? ctx.moveTo(px, y) : ctx.lineTo(px, y);
    }
    ctx.stroke();

    // Center markers
    ctx.strokeStyle = 'oklch(0.78 0.14 195 / 0.4)';
    ctx.setLineDash([2, 3]);
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2, h);
    ctx.stroke();
    ctx.setLineDash([]);

    // Label
    ctx.fillStyle = 'oklch(0.78 0.14 195 / 0.7)';
    ctx.font = '9px JetBrains Mono, monospace';
    ctx.fillText('2870 MHz', w / 2 - 28, h - 4);
  }

  private onDown = (id: string, e: PointerEvent) => {
    e.preventDefault();
    this.dragging = id;
    this.selected = id;
    const item = this.items.find(i => i.id === id);
    if (!item) return;
    const svgEl = this.renderRoot.querySelector('svg') as SVGSVGElement;
    if (!svgEl) return;
    const pt = this.toSvg(e, svgEl);
    this.dragOffset = { dx: pt.x - item.x, dy: pt.y - item.y };
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.dragging) return;
    const svgEl = this.renderRoot.querySelector('svg') as SVGSVGElement;
    if (!svgEl) return;
    const pt = this.toSvg(e, svgEl);
    this.items = this.items.map(it =>
      it.id === this.dragging
        ? { ...it, x: Math.max(20, Math.min(980, pt.x - this.dragOffset.dx)), y: Math.max(20, Math.min(560, pt.y - this.dragOffset.dy)) }
        : it
    );
  };

  private onPointerUp = () => {
    if (this.dragging) {
      scenePositions.value = this.items.map(({ id, x, y }) => ({ id, x, y }));
    }
    this.dragging = null;
  };

  private toSvg(e: PointerEvent, svgEl: SVGSVGElement) {
    const r = svgEl.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * 1000, y: ((e.clientY - r.top) / r.height) * 600 };
  }

  private zoomIn() { this.zoom = Math.min(2.5, this.zoom * 1.2); }
  private zoomOut() { this.zoom = Math.max(0.5, this.zoom / 1.2); }
  private fitView() { this.zoom = 1.0; }
  private toggleLayer(k: 'source' | 'field' | 'label') {
    this.layerVisible = { ...this.layerVisible, [k]: !this.layerVisible[k] };
  }

  override render() {
    const b = lastBPt.value;
    const bnT = [b[0] * 1e9, b[1] * 1e9, b[2] * 1e9];
    const bMagNT = lastBMag.value * 1e9;
    const snr = lastSNR.value;
    const running = simRunning.value;
    const vbW = 1000 / this.zoom;
    const vbH = 600 / this.zoom;
    const vbX = (1000 - vbW) / 2;
    const vbY = (600 - vbH) / 2;

    return html`
      <div class="grid"></div>

      <svg viewBox="${vbX.toFixed(1)} ${vbY.toFixed(1)} ${vbW.toFixed(1)} ${vbH.toFixed(1)}"
           preserveAspectRatio="xMidYMid meet" id="scene-svg">
        <defs>
          <radialGradient id="g-sensor" cx="50%" cy="50%" r="50%">
            <stop offset="0" stop-color="oklch(0.78 0.14 70)" stop-opacity="0.45"/>
            <stop offset="1" stop-color="oklch(0.78 0.14 70)" stop-opacity="0"/>
          </radialGradient>
          <filter id="glow">
            <feGaussianBlur stdDeviation="3" result="b"/>
            <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
          </filter>
          <radialGradient id="g-heart" cx="50%" cy="50%" r="50%">
            <stop offset="0" stop-color="oklch(0.78 0.14 195)" stop-opacity="0.3"/>
            <stop offset="1" stop-color="oklch(0.78 0.14 195)" stop-opacity="0"/>
          </radialGradient>
        </defs>

        <!-- Field lines -->
        ${this.layerVisible.field ? this.items.map(it => svg`
          <line class="field-line anim"
            x1=${it.x} y1=${it.y} x2="500" y2="300"
            stroke=${it.color} stroke-width="1" stroke-opacity="0.45"/>
        `) : ''}

        <!-- Sources -->
        ${this.layerVisible.source ? this.items.map(it => svg`
          <g class=${`draggable ${this.dragging === it.id ? 'dragging' : ''}`}
             transform=${`translate(${it.x.toFixed(0)},${it.y.toFixed(0)})`}
             @pointerdown=${(e: PointerEvent) => this.onDown(it.id, e)}>
            <ellipse cx="0" cy="0" rx="32" ry="22"
              fill=${it.color} fill-opacity="0.12"
              stroke=${it.color} stroke-width="1.5"/>
            <circle cx="0" cy="0" r="4.5" fill=${it.color}/>
            ${this.layerVisible.label ? svg`
              <text class="label" x="0" y="40" text-anchor="middle">${it.name}</text>
              <text class="label" x="0" y="52" text-anchor="middle" font-size="9" fill="var(--ink-3)">${it.type}</text>
            ` : ''}
          </g>
        `) : ''}

        <!-- NV Diamond Sensor (center) -->
        <g id="sensor-g" transform="translate(500, 300)">
          <circle cx="0" cy="0" r="52" fill="url(#g-sensor)"/>
          <g class="crystal anim" stroke="oklch(0.78 0.18 55)" stroke-width="2"
             fill="oklch(0.78 0.18 55 / 0.07)" filter="url(#glow)">
            <polygon points="0,-26 23,-9 14,22 -14,22 -23,-9"/>
            <line x1="-23" y1="-9" x2="23" y2="-9" stroke-width="0.8" stroke-opacity="0.5"/>
          </g>
          <circle cx="0" cy="0" r="3.5" fill="var(--accent)"/>
          <text class="label" x="0" y="66" text-anchor="middle">sensor · 〈111〉 NV</text>
          <text class="label" x="0" y="80" text-anchor="middle" font-size="10">
            |B| <tspan fill="var(--accent)" id="b-mag-svg">${bMagNT.toFixed(3)} nT</tspan>
          </text>
          <text class="label" x="0" y="94" text-anchor="middle" font-size="10">
            [${bnT[0].toFixed(2)}, ${bnT[1].toFixed(2)}, ${bnT[2].toFixed(2)}] nT
          </text>
        </g>

        <!-- SNR indicator ring -->
        <circle cx="500" cy="300" r="60"
          fill="none"
          stroke=${snr > 3 ? 'oklch(0.76 0.16 145)' : snr > 1.5 ? 'oklch(0.78 0.18 55)' : 'oklch(0.68 0.22 25)'}
          stroke-width="1"
          stroke-opacity="0.4"
          stroke-dasharray="${Math.min(snr * 10, 60) * Math.PI} 1000"/>
      </svg>

      <!-- Toolbar -->
      <div class="scene-toolbar">
        <button title="Zoom in" @click=${() => this.zoomIn()}>+</button>
        <button title="Zoom out" @click=${() => this.zoomOut()}>−</button>
        <button title="Fit view" @click=${() => this.fitView()}>⊡</button>
        <button class=${this.layerVisible.source ? 'on' : ''} title="Sources" @click=${() => this.toggleLayer('source')}>●</button>
        <button class=${this.layerVisible.field ? 'on' : ''} title="Field lines" @click=${() => this.toggleLayer('field')}>≈</button>
        <button class=${this.layerVisible.label ? 'on' : ''} title="Labels" @click=${() => this.toggleLayer('label')}>T</button>
      </div>

      <!-- Sim controls -->
      <div class="sim-controls">
        <button class="play" @click=${toggleSim}>
          ${running ? '❚❚' : '▶'}
        </button>
        <span class="speed-badge" @click=${cycleSpeed}>${simSpeed.value}×</span>
      </div>

      <!-- Readout stats -->
      <div class="scene-readout">
        <div class="stat-card">
          <div class="lbl">|B|</div>
          <div class="val amber">${bMagNT.toFixed(3)}<span style="font-size:9px;color:var(--ink-3)"> nT</span></div>
        </div>
        <div class="stat-card">
          <div class="lbl">FPS</div>
          <div class="val cyan">${fps.value > 0 ? Math.round(fps.value) : '—'}</div>
        </div>
        <div class="stat-card">
          <div class="lbl">SNR</div>
          <div class="val mint">${snr > 0 ? snr.toFixed(1) : '—'}</div>
        </div>
      </div>

      <!-- ODMR mini chart -->
      <div class="odmr-card">
        <div class="lbl">ODMR Spectrum</div>
        <canvas id="odmr-canvas"></canvas>
      </div>
    `;
  }
}
