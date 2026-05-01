/**
 * GhostGrid Top Bar Component
 * Status bar with connection indicators, sim controls, and branding
 */
import { LitElement, html, css } from 'lit';
import { customElement } from 'lit/decorators.js';
import { effect } from '@preact/signals-core';
import {
  wsConnected, wsLatency, simRunning, simSpeed, simTick, fps,
  theme, toggleSim, cycleSpeed, showGhostMurmur, showSettings, showHelp,
  sidebarOpen, activePanel, vitals, personCount, simMode,
  hardwareStatus, nvDataSource, sarDataSource, csiNodesOnline
} from '../store/appStore';

@customElement('gg-topbar')
export class GGTopbar extends LitElement {
  static styles = css`
    :host {
      display: flex;
      align-items: center;
      height: var(--topbar-h, 48px);
      background: var(--bg-1);
      border-bottom: 1px solid var(--line);
      padding: 0 12px 0 0;
      z-index: 10;
      flex-shrink: 0;
      position: relative;
      overflow: hidden;
    }

    /* Subtle scan-line overlay */
    :host::after {
      content: '';
      position: absolute;
      top: 0; left: 0; right: 0;
      height: 1px;
      background: linear-gradient(90deg, transparent, var(--accent-2), transparent);
      opacity: 0.3;
    }

    .brand {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 0 16px;
      width: var(--rail-w, 56px);
      flex-shrink: 0;
    }

    .logo-mark {
      width: 28px;
      height: 28px;
      position: relative;
    }

    .logo-mark svg {
      width: 100%;
      height: 100%;
    }

    .wordmark {
      font-size: 13px;
      font-weight: 700;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      background: linear-gradient(135deg, var(--accent) 0%, var(--accent-2) 100%);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
      background-clip: text;
      white-space: nowrap;
    }

    .divider {
      width: 1px;
      height: 24px;
      background: var(--line);
      margin: 0 8px;
      flex-shrink: 0;
    }

    /* Mode tabs */
    .tabs {
      display: flex;
      gap: 2px;
      flex: 1;
      overflow: hidden;
    }

    .tab {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 6px 12px;
      border-radius: var(--radius-sm);
      font-size: 11px;
      font-weight: 500;
      letter-spacing: 0.04em;
      cursor: pointer;
      color: var(--ink-3);
      border: 1px solid transparent;
      background: transparent;
      transition: all 0.15s var(--ease);
      white-space: nowrap;
    }

    .tab:hover {
      color: var(--ink);
      background: var(--bg-2);
    }

    .tab.active {
      color: var(--ink);
      background: var(--bg-3);
      border-color: var(--line-2);
    }

    .tab .dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      flex-shrink: 0;
    }

    .tab.nvsim .dot { background: var(--accent); }
    .tab.csi .dot { background: var(--accent-2); }
    .tab.sar .dot { background: var(--accent-3); }
    .tab.fusion .dot { background: var(--accent-4); }

    /* Status group */
    .status-group {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-left: auto;
      flex-shrink: 0;
    }

    .status-pill {
      display: flex;
      align-items: center;
      gap: 5px;
      padding: 4px 10px;
      border-radius: 9999px;
      font-size: 10px;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      border: 1px solid;
    }

    .status-pill.connected {
      background: oklch(0.72 0.16 150 / 0.1);
      color: var(--accent-4);
      border-color: oklch(0.72 0.16 150 / 0.25);
    }

    .status-pill.disconnected {
      background: oklch(0.68 0.22 25 / 0.1);
      color: var(--danger);
      border-color: oklch(0.68 0.22 25 / 0.25);
    }

    .status-pill .led {
      width: 6px;
      height: 6px;
      border-radius: 50%;
    }

    .connected .led {
      background: var(--accent-4);
      box-shadow: 0 0 6px var(--accent-4);
      animation: pulse-glow 2s ease-in-out infinite;
    }

    .disconnected .led {
      background: var(--danger);
    }

    @keyframes pulse-glow {
      0%, 100% { opacity: 1; box-shadow: 0 0 6px currentColor; }
      50% { opacity: 0.5; box-shadow: 0 0 2px currentColor; }
    }

    .metric {
      display: flex;
      flex-direction: column;
      align-items: center;
      min-width: 50px;
    }

    .metric .lbl {
      font-size: 8.5px;
      text-transform: uppercase;
      letter-spacing: 0.07em;
      color: var(--ink-3);
      font-weight: 600;
    }

    .metric .val {
      font-family: var(--mono);
      font-size: 11px;
      font-weight: 600;
      color: var(--ink);
    }

    .metric .val.amber { color: var(--accent); }
    .metric .val.cyan { color: var(--accent-2); }
    .metric .val.mint { color: var(--accent-4); }

    /* Ghost Murmur button */
    .ghost-btn {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 5px 12px;
      background: oklch(0.72 0.18 330 / 0.1);
      border: 1px solid oklch(0.72 0.18 330 / 0.3);
      border-radius: var(--radius-sm);
      color: var(--accent-3);
      font-size: 10px;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      cursor: pointer;
      transition: all 0.15s;
    }

    .ghost-btn:hover {
      background: oklch(0.72 0.18 330 / 0.2);
      border-color: oklch(0.72 0.18 330 / 0.5);
    }

    .icon-btn {
      width: 32px;
      height: 32px;
      display: grid;
      place-items: center;
      border-radius: var(--radius-sm);
      border: 1px solid var(--line);
      background: transparent;
      color: var(--ink-3);
      cursor: pointer;
      font-size: 14px;
      transition: all 0.15s;
    }

    .icon-btn:hover {
      color: var(--ink);
      background: var(--bg-2);
      border-color: var(--line-2);
    }

    /* Person detection indicator */
    .person-indicator {
      display: flex;
      align-items: center;
      gap: 5px;
      padding: 4px 10px;
      border-radius: 9999px;
      font-size: 10px;
      font-weight: 600;
      letter-spacing: 0.04em;
      background: oklch(0.78 0.14 195 / 0.1);
      color: var(--accent-2);
      border: 1px solid oklch(0.78 0.14 195 / 0.25);
    }

    .person-indicator.empty {
      background: var(--bg-2);
      color: var(--ink-4);
      border-color: var(--line);
    }
  `;

  override connectedCallback() {
    super.connectedCallback();
    effect(() => {
      wsConnected.value; wsLatency.value; simRunning.value; simSpeed.value;
      simTick.value; fps.value; theme.value; activePanel.value;
      personCount.value; vitals.value; hardwareStatus.value;
      nvDataSource.value; sarDataSource.value; csiNodesOnline.value;
      this.requestUpdate();
    });
  }

  private setPanel(p: typeof activePanel['value']) {
    activePanel.value = p as any;
  }

  override render() {
    const connected = wsConnected.value;
    const latency = wsLatency.value;
    const running = simRunning.value;
    const panel = activePanel.value;
    const pc = personCount.value;
    const hr = vitals.value.heartRate;
    const hw = hardwareStatus.value;
    const nvSrc = nvDataSource.value;
    const sarSrc = sarDataSource.value;
    const csiNodes = csiNodesOnline.value;

    return html`
      <!-- Brand -->
      <div class="brand" style="width:${56}px">
        <div class="logo-mark">
          <svg viewBox="0 0 28 28" fill="none">
            <polygon points="14,2 26,20 2,20" stroke="oklch(0.78 0.18 55)" stroke-width="1.5" fill="oklch(0.78 0.18 55 / 0.08)"/>
            <circle cx="14" cy="14" r="4" stroke="oklch(0.78 0.14 195)" stroke-width="1.5" fill="oklch(0.78 0.14 195 / 0.2)"/>
            <line x1="14" y1="2" x2="14" y2="26" stroke="oklch(0.78 0.14 195 / 0.3)" stroke-width="0.8"/>
            <line x1="2" y1="14" x2="26" y2="14" stroke="oklch(0.78 0.14 195 / 0.3)" stroke-width="0.8"/>
          </svg>
        </div>
      </div>

      <span class="wordmark">GhostGrid</span>

      <div class="divider"></div>

      <!-- Mode Tabs -->
      <div class="tabs">
        <button class="tab nvsim ${panel === 'nvsim' ? 'active' : ''}" @click=${() => this.setPanel('nvsim')}>
          <span class="dot"></span> NV-Sim
        </button>
        <button class="tab csi ${panel === 'csi' ? 'active' : ''}" @click=${() => this.setPanel('csi')}>
          <span class="dot"></span> CSI Sensing
        </button>
        <button class="tab sar ${panel === 'sar' ? 'active' : ''}" @click=${() => this.setPanel('sar')}>
          <span class="dot"></span> SAR/SAT
        </button>
        <button class="tab fusion ${panel === 'fusion' ? 'active' : ''}" @click=${() => this.setPanel('fusion')}>
          <span class="dot"></span> Fusion
        </button>

        <div class="divider"></div>

        <button class="ghost-btn" @click=${() => { showGhostMurmur.value = !showGhostMurmur.value; }}>
          ◈ Ghost Murmur
        </button>
      </div>

      <!-- Status Group -->
      <div class="status-group">
        <!-- Person detection -->
        <div class="person-indicator ${pc > 0 ? '' : 'empty'}">
          ${pc > 0 ? html`
            <svg width="10" height="12" viewBox="0 0 10 12" fill="currentColor">
              <circle cx="5" cy="3" r="2.5"/>
              <path d="M1 10c0-2.2 1.8-4 4-4s4 1.8 4 4"/>
            </svg>
            ${pc} detected · ${hr.toFixed(0)} BPM
          ` : html`
            <svg width="10" height="12" viewBox="0 0 10 12" fill="currentColor" opacity="0.5">
              <circle cx="5" cy="3" r="2.5"/>
              <path d="M1 10c0-2.2 1.8-4 4-4s4 1.8 4 4"/>
            </svg>
            No persons
          `}
        </div>

        <!-- FPS -->
        <div class="metric">
          <span class="lbl">FPS</span>
          <span class="val cyan">${fps.value > 0 ? Math.round(fps.value) : '—'}</span>
        </div>

        <!-- Latency -->
        <div class="metric">
          <span class="lbl">LAT</span>
          <span class="val mint">${latency > 0 ? latency + 'ms' : '—'}</span>
        </div>

        <!-- Tick -->
        <div class="metric">
          <span class="lbl">TICK</span>
          <span class="val amber">${simTick.value.toString(16).padStart(4, '0').toUpperCase()}</span>
        </div>

        <div class="divider"></div>

        <!-- Hardware source badges -->
        <div style="display:flex;gap:4px;align-items:center">
          <div style="
            padding:2px 7px;border-radius:9999px;font-size:8px;font-weight:700;
            letter-spacing:0.06em;text-transform:uppercase;
            background:${hw.nvLive ? 'oklch(0.72 0.16 150 / 0.12)' : 'var(--bg-2)'};
            color:${hw.nvLive ? 'var(--accent-4)' : 'var(--ink-4)'};
            border:1px solid ${hw.nvLive ? 'oklch(0.72 0.16 150 / 0.3)' : 'var(--line)'};
          " title="NV Magnetometer source: ${nvSrc}">
            NV ${hw.nvLive ? '●' : '○'}
          </div>
          <div style="
            padding:2px 7px;border-radius:9999px;font-size:8px;font-weight:700;
            letter-spacing:0.06em;text-transform:uppercase;
            background:${hw.csiLive ? 'oklch(0.78 0.14 195 / 0.12)' : 'var(--bg-2)'};
            color:${hw.csiLive ? 'var(--accent-2)' : 'var(--ink-4)'};
            border:1px solid ${hw.csiLive ? 'oklch(0.78 0.14 195 / 0.3)' : 'var(--line)'};
          " title="CSI: ${csiNodes} node(s) online">
            CSI ${hw.csiLive ? '●' + csiNodes : '○'}
          </div>
          <div style="
            padding:2px 7px;border-radius:9999px;font-size:8px;font-weight:700;
            letter-spacing:0.06em;text-transform:uppercase;
            background:${hw.sarLive ? 'oklch(0.72 0.18 330 / 0.12)' : 'var(--bg-2)'};
            color:${hw.sarLive ? 'var(--accent-3)' : 'var(--ink-4)'};
            border:1px solid ${hw.sarLive ? 'oklch(0.72 0.18 330 / 0.3)' : 'var(--line)'};
          " title="SAR source: ${sarSrc}">
            SAR ${hw.sarLive ? '●' : '○'}
          </div>
        </div>

        <div class="divider"></div>

        <!-- WS Status -->
        <div class="status-pill ${connected ? 'connected' : 'disconnected'}">
          <div class="led"></div>
          ${connected ? 'LIVE' : 'OFFLINE'}
        </div>

        <!-- Theme toggle -->
        <button class="icon-btn" title="Toggle theme" @click=${() => { theme.value = theme.value === 'dark' ? 'light' : 'dark'; }}>
          ${theme.value === 'dark' ? '☀' : '◑'}
        </button>

        <!-- Sidebar toggle -->
        <button class="icon-btn" title="Toggle sidebar" @click=${() => { sidebarOpen.value = !sidebarOpen.value; }}>
          ⊞
        </button>
      </div>
    `;
  }
}
