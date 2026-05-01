/**
 * GhostGrid Ghost Murmur Panel
 * Open-source reality check on NV-based human sensing
 */
import { LitElement, html, css } from 'lit';
import { customElement } from 'lit/decorators.js';
import { effect } from '@preact/signals-core';
import { showGhostMurmur, lastBMag, lastSNR, vitals, witnessHash, simTick } from '../store/appStore';

@customElement('gg-ghost-murmur')
export class GGGhostMurmur extends LitElement {
  static styles = css`
    :host {
      display: block;
      max-width: 860px;
      width: 100%;
    }

    .card {
      background: var(--bg-1);
      border: 1px solid var(--line-2);
      border-radius: var(--radius-lg);
      overflow: hidden;
    }

    .card-header {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 16px 20px;
      border-bottom: 1px solid var(--line);
      background: var(--bg-2);
    }

    .ghost-icon {
      font-size: 24px;
    }

    .card-title {
      font-size: 16px;
      font-weight: 700;
      color: var(--ink);
    }

    .card-subtitle {
      font-size: 11px;
      color: var(--ink-3);
      margin-top: 2px;
    }

    .close-btn {
      margin-left: auto;
      width: 32px; height: 32px;
      display: grid;
      place-items: center;
      border-radius: var(--radius-sm);
      border: 1px solid var(--line);
      background: transparent;
      color: var(--ink-3);
      cursor: pointer;
      font-size: 16px;
    }

    .close-btn:hover { background: var(--bg-3); color: var(--ink); }

    .card-body {
      padding: 20px;
      display: flex;
      flex-direction: column;
      gap: 16px;
      max-height: 80vh;
      overflow-y: auto;
    }

    /* Press claim section */
    .press-banner {
      background: oklch(0.72 0.18 330 / 0.08);
      border: 1px solid oklch(0.72 0.18 330 / 0.2);
      border-radius: var(--radius-sm);
      padding: 12px 16px;
    }

    .press-banner h3 {
      font-size: 12px;
      font-weight: 700;
      color: var(--accent-3);
      margin-bottom: 8px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
    }

    .press-banner p {
      font-size: 11px;
      color: var(--ink-2);
      line-height: 1.6;
    }

    /* Physics reality check */
    .physics-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
    }

    .physics-card {
      background: var(--bg-2);
      border: 1px solid var(--line);
      border-radius: var(--radius-sm);
      padding: 12px;
    }

    .physics-card h4 {
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.07em;
      color: var(--ink-3);
      margin-bottom: 8px;
    }

    .physics-card .formula {
      font-family: var(--mono);
      font-size: 12px;
      color: var(--accent-2);
      padding: 6px 8px;
      background: var(--bg-3);
      border-radius: 4px;
      margin-bottom: 6px;
    }

    .physics-card p {
      font-size: 10.5px;
      color: var(--ink-3);
      line-height: 1.5;
    }

    /* Live demo */
    .live-demo {
      background: var(--bg-2);
      border: 1px solid var(--line-2);
      border-radius: var(--radius-sm);
      padding: 14px 16px;
    }

    .live-demo h3 {
      font-size: 11px;
      font-weight: 700;
      color: var(--accent-4);
      text-transform: uppercase;
      letter-spacing: 0.07em;
      margin-bottom: 10px;
    }

    .live-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 8px;
    }

    .live-stat {
      background: var(--bg-3);
      border: 1px solid var(--line);
      border-radius: var(--radius-sm);
      padding: 8px 10px;
      text-align: center;
    }

    .live-stat .lbl {
      font-size: 8.5px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--ink-3);
      font-weight: 600;
    }

    .live-stat .val {
      font-family: var(--mono);
      font-size: 14px;
      font-weight: 700;
      margin-top: 3px;
    }

    .live-stat .val.amber { color: var(--accent); }
    .live-stat .val.cyan { color: var(--accent-2); }
    .live-stat .val.mint { color: var(--accent-4); }

    /* Ethics section */
    .ethics-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .ethics-item {
      display: flex;
      gap: 8px;
      align-items: flex-start;
      font-size: 11px;
      color: var(--ink-2);
    }

    .ethics-icon { flex-shrink: 0; color: var(--accent-4); }

    /* BOM */
    .bom-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
    }

    .bom-item {
      background: var(--bg-2);
      border: 1px solid var(--line);
      border-radius: var(--radius-sm);
      padding: 8px 10px;
      font-size: 10.5px;
    }

    .bom-item .name { color: var(--ink-2); margin-bottom: 4px; }
    .bom-item .price { font-family: var(--mono); color: var(--accent); font-weight: 700; }

    .witness-bar {
      background: var(--bg-0);
      border: 1px solid var(--line);
      border-radius: var(--radius-sm);
      padding: 8px 12px;
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 10px;
      font-family: var(--mono);
    }

    .witness-label { color: var(--ink-3); }
    .witness-hash { color: var(--accent-2); }
    .witness-tick { color: var(--ink-4); margin-left: auto; }

    h3.section {
      font-size: 11px;
      font-weight: 700;
      color: var(--ink-2);
      margin-bottom: 8px;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    h3.section::after { content:''; flex:1; height:1px; background:var(--line); }
  `;

  override connectedCallback() {
    super.connectedCallback();
    effect(() => {
      lastBMag.value; lastSNR.value; vitals.value; witnessHash.value; simTick.value;
      this.requestUpdate();
    });
  }

  override render() {
    const bMag = lastBMag.value * 1e12;
    const snr = lastSNR.value;
    const v = vitals.value;
    const hash = witnessHash.value;

    return html`
      <div class="card">
        <div class="card-header">
          <span class="ghost-icon">◈</span>
          <div>
            <div class="card-title">Ghost Murmur — Open-Source Reality Check</div>
            <div class="card-subtitle">NV magnetometry · Physics verification · ADR-092 · April 2026</div>
          </div>
          <button class="close-btn" @click=${() => { showGhostMurmur.value = false; }}>✕</button>
        </div>

        <div class="card-body">
          <!-- Press banner -->
          <div class="press-banner">
            <h3>📰 What the Press Reported</h3>
            <p>
              <strong>3 Apr 2026:</strong> USAF F-15E pilot "Dude 44 Bravo" evades detection in southern Iran.
              President Trump suggested detection from 40 miles at night; CIA Director Ratcliffe said "invisible to the enemy, but not to the CIA."
              Named technology: <strong>"Ghost Murmur"</strong> — Lockheed Skunk Works, using NV defects in synthetic diamond + AI to extract a heartbeat from environmental noise.
              <br/><em>Outlets: Newsweek · Scientific American · Military.com · WION · HN #47679241</em>
            </p>
          </div>

          <!-- Physics check -->
          <h3 class="section">Physics Reality Check</h3>
          <div class="physics-grid">
            <div class="physics-card">
              <h4>Magnetocardiogram (MCG) Scaling</h4>
              <div class="formula">|B| = μ₀·m / (4π·r³)</div>
              <p>At 1 km, the heartbeat field drops to ~10⁻¹² of its 10 cm value. Best published NV-ensemble: 0.9 pT/√Hz [Wolf 2015]. At 40 miles: ~10⁻¹⁵ pT — 2 billion× below the record.</p>
            </div>
            <div class="physics-card">
              <h4>What GhostGrid Actually Builds</h4>
              <div class="formula">r_max ≈ 10–50 m (COTS)</div>
              <p>ESP32-S3 WiFi CSI + NV ensemble: 10–50m range, 60–90% presence detection, 70–85% HR/BR accuracy. Honest, buildable, $165 hardware budget.</p>
            </div>
          </div>

          <!-- Live nvsim demo -->
          <h3 class="section">Live nvsim — GhostGrid Sensor</h3>
          <div class="live-demo">
            <h3>● Real-time NV Sensor Readings</h3>
            <div class="live-grid">
              <div class="live-stat">
                <div class="lbl">|B| magnitude</div>
                <div class="val amber">${bMag.toFixed(3)}<br/><span style="font-size:9px">pT</span></div>
              </div>
              <div class="live-stat">
                <div class="lbl">SNR</div>
                <div class="val cyan">${snr.toFixed(2)}</div>
              </div>
              <div class="live-stat">
                <div class="lbl">Heart Rate</div>
                <div class="val amber">${v.heartRate.toFixed(1)}<br/><span style="font-size:9px">BPM</span></div>
              </div>
              <div class="live-stat">
                <div class="lbl">P(alive)</div>
                <div class="val mint">${(v.pAlive * 100).toFixed(1)}<span style="font-size:9px">%</span></div>
              </div>
            </div>
            <!-- Witness hash -->
            <div class="witness-bar" style="margin-top:10px">
              <span class="witness-label">SHA-256 Witness:</span>
              <span class="witness-hash">${hash || 'computing...'}</span>
              <span class="witness-tick">TICK ${simTick.value.toString(16).toUpperCase().padStart(4,'0')}</span>
            </div>
          </div>

          <!-- Bill of materials -->
          <h3 class="section">Build Today — $165 BOM</h3>
          <div class="bom-grid">
            <div class="bom-item">
              <div class="name">3× ESP32-S3 8MB</div>
              <div class="price">$9 ea → $27</div>
            </div>
            <div class="bom-item">
              <div class="name">3× PoE + Cat6</div>
              <div class="price">$6 ea → $18</div>
            </div>
            <div class="bom-item">
              <div class="name">Seeed MR60BHA2</div>
              <div class="price">$15</div>
            </div>
            <div class="bom-item">
              <div class="name">Raspberry Pi 5 8GB</div>
              <div class="price">$80</div>
            </div>
            <div class="bom-item">
              <div class="name">GbE Switch</div>
              <div class="price">$25</div>
            </div>
            <div class="bom-item" style="background:oklch(0.78 0.18 55 / 0.08);border-color:oklch(0.78 0.18 55 / 0.25)">
              <div class="name" style="color:var(--accent);font-weight:700">Total</div>
              <div class="price" style="font-size:16px">$165</div>
            </div>
          </div>

          <!-- Ethics -->
          <h3 class="section">Privacy & Ethics (ADR-040)</h3>
          <div class="ethics-list">
            <div class="ethics-item"><span class="ethics-icon">✓</span>Civilian opt-in only — search-and-rescue, elder-care, occupancy, ICU vitals.</div>
            <div class="ethics-item"><span class="ethics-icon">✓</span>No directional pursuit — no beam-steering, target-following, or remote person-of-interest tracking.</div>
            <div class="ethics-item"><span class="ethics-icon">✓</span>Data minimisation — fused output is (presence, HR, BR, pose, p_alive); raw streams discarded at the edge.</div>
            <div class="ethics-item"><span class="ethics-icon">✓</span>PII gates block identifying biometric streams from leaving the local mesh without consent.</div>
            <div class="ethics-item"><span class="ethics-icon">✓</span>No export-controlled hardware — GhostGrid targets &lt;$50 COTS.</div>
          </div>

          <!-- Cross-references -->
          <div style="padding:10px;background:var(--bg-0);border-radius:var(--radius-sm);font-size:9.5px;color:var(--ink-4)">
            <strong style="color:var(--ink-3)">ADRs:</strong> 014 · 021 · 024 · 027 · 028 · 029 · 040 · 086 · 089 · 090 · 091 · 092 · 093<br/>
            <strong style="color:var(--ink-3)">Physics:</strong> Cohen 1970 · Bison 2009 · Wolf 2015 · Barry RMP 2020 · Doherty 2013<br/>
            <em>GhostGrid is not affiliated with any classified program. "Ghost Murmur" references are to the publicly-reported open-press program of April 2026.</em>
          </div>
        </div>
      </div>
    `;
  }
}
