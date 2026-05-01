/**
 * GhostGrid Right Sidebar - Sensor config, ADRs, and live telemetry
 */
import { LitElement, html, css } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { effect } from '@preact/signals-core';
import {
  sensorConfig, rfEmitters, sarTargets, sarFrame, vitals,
  lastBMag, lastSNR, odmrContrast, personCount, wsConnected, simTick
} from '../store/appStore';

@customElement('gg-sidebar')
export class GGSidebar extends LitElement {
  @state() private activeTab: 'config' | 'rf' | 'adr' | 'sar' = 'config';

  static styles = css`
    :host {
      display: flex;
      flex-direction: column;
      height: 100%;
      background: var(--bg-1);
      overflow: hidden;
    }

    .tab-bar {
      display: flex;
      border-bottom: 1px solid var(--line);
      flex-shrink: 0;
    }

    .tab {
      flex: 1;
      padding: 8px 4px;
      font-size: 9px;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      text-align: center;
      cursor: pointer;
      color: var(--ink-3);
      border: none;
      background: transparent;
      border-bottom: 2px solid transparent;
      transition: all 0.15s;
    }

    .tab:hover { color: var(--ink); }
    .tab.active { color: var(--accent-2); border-bottom-color: var(--accent-2); }

    .tab-content {
      flex: 1;
      overflow-y: auto;
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    /* Section */
    .section-title {
      font-size: 9px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--ink-3);
      margin-bottom: 6px;
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .section-title::after {
      content: '';
      flex: 1;
      height: 1px;
      background: var(--line);
    }

    /* KV row */
    .kv-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      font-size: 10.5px;
      padding: 3px 0;
      border-bottom: 1px solid var(--line);
    }

    .kv-key { color: var(--ink-3); }
    .kv-val {
      font-family: var(--mono);
      font-size: 10.5px;
      font-weight: 600;
      color: var(--ink);
    }
    .kv-val.amber { color: var(--accent); }
    .kv-val.cyan { color: var(--accent-2); }
    .kv-val.mint { color: var(--accent-4); }
    .kv-val.rose { color: var(--accent-3); }

    /* Status dot */
    .status-dot {
      display: inline-block;
      width: 6px; height: 6px;
      border-radius: 50%;
      margin-right: 4px;
    }
    .status-dot.active { background: var(--accent-4); box-shadow: 0 0 5px var(--accent-4); }
    .status-dot.inactive { background: var(--ink-4); }

    /* CSI Node card */
    .node-card {
      background: var(--bg-2);
      border: 1px solid var(--line);
      border-radius: var(--radius-sm);
      padding: 8px 10px;
      font-size: 10.5px;
    }

    .node-id {
      font-family: var(--mono);
      font-weight: 700;
      color: var(--accent-2);
      margin-bottom: 4px;
    }

    .node-stats {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 2px 8px;
    }

    .node-stats .k { color: var(--ink-3); font-size: 9.5px; }
    .node-stats .v { font-family: var(--mono); font-size: 9.5px; color: var(--ink-2); }

    /* RF emitter */
    .emitter-card {
      background: var(--bg-2);
      border: 1px solid var(--line);
      border-radius: var(--radius-sm);
      padding: 8px 10px;
    }

    .emitter-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 4px;
    }

    .emitter-type {
      font-size: 9.5px;
      font-weight: 600;
      color: var(--accent-3);
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }

    .emitter-conf {
      font-family: var(--mono);
      font-size: 9.5px;
      color: var(--accent-4);
    }

    .emitter-details {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 2px 8px;
      font-size: 9.5px;
    }

    .emitter-details .k { color: var(--ink-3); }
    .emitter-details .v { font-family: var(--mono); color: var(--ink-2); }

    /* ADR list */
    .adr-item {
      display: flex;
      gap: 8px;
      padding: 6px 0;
      border-bottom: 1px solid var(--line);
      font-size: 10.5px;
    }

    .adr-num {
      font-family: var(--mono);
      font-weight: 700;
      color: var(--accent-2);
      min-width: 36px;
    }

    .adr-title { color: var(--ink-2); flex: 1; }

    .adr-status {
      font-size: 8.5px;
      font-weight: 600;
      padding: 1px 6px;
      border-radius: 9999px;
    }

    .adr-status.accepted { background: oklch(0.76 0.16 145 / 0.15); color: var(--accent-4); }
    .adr-status.proposed { background: oklch(0.78 0.14 195 / 0.15); color: var(--accent-2); }
    .adr-status.draft { background: var(--bg-3); color: var(--ink-3); }
  `;

  override connectedCallback() {
    super.connectedCallback();
    effect(() => {
      sensorConfig.value; rfEmitters.value; sarFrame.value;
      vitals.value; lastBMag.value; lastSNR.value; simTick.value;
      this.requestUpdate();
    });
  }

  override render() {
    return html`
      <div class="tab-bar">
        <button class="tab ${this.activeTab === 'config' ? 'active' : ''}" @click=${() => { this.activeTab = 'config'; }}>Config</button>
        <button class="tab ${this.activeTab === 'rf' ? 'active' : ''}" @click=${() => { this.activeTab = 'rf'; }}>RF Intel</button>
        <button class="tab ${this.activeTab === 'sar' ? 'active' : ''}" @click=${() => { this.activeTab = 'sar'; }}>SAR</button>
        <button class="tab ${this.activeTab === 'adr' ? 'active' : ''}" @click=${() => { this.activeTab = 'adr'; }}>ADRs</button>
      </div>

      <div class="tab-content">
        ${this.activeTab === 'config' ? this.renderConfig() : ''}
        ${this.activeTab === 'rf' ? this.renderRF() : ''}
        ${this.activeTab === 'sar' ? this.renderSAR() : ''}
        ${this.activeTab === 'adr' ? this.renderADRs() : ''}
      </div>
    `;
  }

  private renderConfig() {
    const cfg = sensorConfig.value;
    const bMag = lastBMag.value * 1e12;
    const snr = lastSNR.value;
    const contrast = odmrContrast.value;

    return html`
      <!-- NV Sensor -->
      <div>
        <div class="section-title">NV Magnetometer</div>
        <div class="kv-row"><span class="kv-key">Type</span><span class="kv-val">${cfg?.nvSensor?.type ?? 'NV-ensemble'}</span></div>
        <div class="kv-row"><span class="kv-key">Crystal</span><span class="kv-val">${cfg?.nvSensor?.crystal ?? 'synthetic-diamond'}</span></div>
        <div class="kv-row"><span class="kv-key">Axis</span><span class="kv-val">${cfg?.nvSensor?.axis ?? '[111]'}</span></div>
        <div class="kv-row"><span class="kv-key">Sensitivity</span><span class="kv-val cyan">${cfg?.nvSensor?.sensitivity ?? '0.9 pT/√Hz'}</span></div>
        <div class="kv-row"><span class="kv-key">ODMR freq</span><span class="kv-val">2870 MHz</span></div>
        <div class="kv-row"><span class="kv-key">Bandwidth</span><span class="kv-val">100 Hz</span></div>
        <div class="kv-row"><span class="kv-key">Status</span><span class="kv-val mint"><span class="status-dot active"></span>ACTIVE</span></div>
      </div>

      <!-- Live readings -->
      <div>
        <div class="section-title">Live Readings</div>
        <div class="kv-row"><span class="kv-key">|B| magnitude</span><span class="kv-val amber">${bMag.toFixed(4)} pT</span></div>
        <div class="kv-row"><span class="kv-key">SNR</span><span class="kv-val ${snr > 3 ? 'mint' : snr > 1.5 ? 'amber' : 'rose'}">${snr.toFixed(2)}</span></div>
        <div class="kv-row"><span class="kv-key">ODMR contrast</span><span class="kv-val cyan">${(contrast * 100).toFixed(2)}%</span></div>
        <div class="kv-row"><span class="kv-key">Heart rate</span><span class="kv-val amber">${vitals.value.heartRate.toFixed(1)} BPM</span></div>
        <div class="kv-row"><span class="kv-key">Breath rate</span><span class="kv-val mint">${vitals.value.breathRate.toFixed(1)} /min</span></div>
        <div class="kv-row"><span class="kv-key">P(alive)</span><span class="kv-val cyan">${(vitals.value.pAlive * 100).toFixed(1)}%</span></div>
      </div>

      <!-- CSI Nodes -->
      <div>
        <div class="section-title">CSI Sensor Nodes</div>
        ${(cfg?.csiNodes ?? []).map((n: any) => html`
          <div class="node-card">
            <div class="node-id">
              <span class="status-dot ${n.status === 'active' ? 'active' : 'inactive'}"></span>
              ${n.id}
            </div>
            <div class="node-stats">
              <span class="k">Band</span><span class="v">${n.band}</span>
              <span class="k">Channel</span><span class="v">${n.channel}</span>
              <span class="k">RSSI</span><span class="v">${n.rssi} dBm</span>
              <span class="k">Antennas</span><span class="v">${n.antennas}</span>
            </div>
          </div>
        `)}
      </div>
    `;
  }

  private renderRF() {
    const emitters = rfEmitters.value;

    return html`
      <div>
        <div class="section-title">RF Emitter Geolocations</div>
        <div class="kv-row">
          <span class="kv-key">Source</span>
          <span class="kv-val cyan">GhostGrid-Alpha</span>
        </div>
        <div class="kv-row">
          <span class="kv-key">Detections</span>
          <span class="kv-val amber">${emitters.length}</span>
        </div>
      </div>

      ${emitters.map(e => html`
        <div class="emitter-card">
          <div class="emitter-header">
            <span class="emitter-type">${e.type?.replace('_', ' ')}</span>
            <span class="emitter-conf">${(e.confidence * 100).toFixed(0)}% conf</span>
          </div>
          <div class="emitter-details">
            <span class="k">ID</span><span class="v">${e.id}</span>
            <span class="k">Freq</span><span class="v">${this.formatFreq(e.freq)}</span>
            <span class="k">Power</span><span class="v">${e.power?.toFixed(1)} dBm</span>
            <span class="k">Loc</span><span class="v">${e.lat?.toFixed(4)}, ${e.lon?.toFixed(4)}</span>
          </div>
        </div>
      `)}
    `;
  }

  private renderSAR() {
    const sf = sarFrame.value;
    const targets = sarTargets.value;

    return html`
      <div>
        <div class="section-title">Sentinel-1 Mission</div>
        ${sf ? html`
          <div class="kv-row"><span class="kv-key">Satellite</span><span class="kv-val">${sf.mission}</span></div>
          <div class="kv-row"><span class="kv-key">Pass</span><span class="kv-val">${sf.pass}</span></div>
          <div class="kv-row"><span class="kv-key">Polarization</span><span class="kv-val">${sf.polarization}</span></div>
          <div class="kv-row"><span class="kv-key">Inc. angle</span><span class="kv-val">${sf.incidenceAngle}°</span></div>
          <div class="kv-row"><span class="kv-key">Resolution</span><span class="kv-val">${sf.resolution?.range}×${sf.resolution?.azimuth} m</span></div>
        ` : html`<div style="font-size:10px;color:var(--ink-4)">Awaiting SAR pass...</div>`}
      </div>

      ${sf?.targets ? html`
        <div>
          <div class="section-title">Deformation Targets</div>
          ${sf.targets.map((t: any) => html`
            <div class="kv-row">
              <span class="kv-key">${t.name}</span>
              <span class="kv-val ${t.deformation?.alert ? 'rose' : 'mint'}">
                ${t.deformation?.los?.toFixed(2)} mm
                ${t.deformation?.alert ? ' ⚠' : ''}
              </span>
            </div>
          `)}
        </div>
      ` : ''}
    `;
  }

  private renderADRs() {
    const adrs = [
      { num: 'ADR-014', title: 'Signal chain architecture', status: 'accepted' },
      { num: 'ADR-021', title: 'Vitals extraction pipeline', status: 'accepted' },
      { num: 'ADR-024', title: 'AETHER sensor fusion', status: 'accepted' },
      { num: 'ADR-027', title: 'MERIDIAN transport protocol', status: 'accepted' },
      { num: 'ADR-028', title: 'Witness audit trail (SHA-256)', status: 'accepted' },
      { num: 'ADR-029', title: 'RuvSense hardware interface', status: 'accepted' },
      { num: 'ADR-040', title: 'PII gates & privacy', status: 'accepted' },
      { num: 'ADR-086', title: 'ESP32 RaBitQ quantization', status: 'accepted' },
      { num: 'ADR-089', title: 'nvsim WASM pipeline', status: 'accepted' },
      { num: 'ADR-090', title: 'Lindblad master equation', status: 'proposed' },
      { num: 'ADR-091', title: 'Sub-THz radar research', status: 'draft' },
      { num: 'ADR-092', title: 'GhostGrid dashboard', status: 'accepted' },
      { num: 'ADR-093', title: 'Scene canvas & drag API', status: 'accepted' },
    ];

    return html`
      <div>
        <div class="section-title">Architecture Decision Records</div>
        ${adrs.map(a => html`
          <div class="adr-item">
            <span class="adr-num">${a.num}</span>
            <span class="adr-title">${a.title}</span>
            <span class="adr-status ${a.status}">${a.status}</span>
          </div>
        `)}
      </div>
    `;
  }

  private formatFreq(hz: number): string {
    if (hz >= 1e9) return (hz / 1e9).toFixed(2) + ' GHz';
    if (hz >= 1e6) return (hz / 1e6).toFixed(1) + ' MHz';
    return hz + ' Hz';
  }
}
