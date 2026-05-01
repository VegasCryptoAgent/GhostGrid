/**
 * GhostGrid Navigation Rail (left sidebar)
 */
import { LitElement, html, css } from 'lit';
import { customElement } from 'lit/decorators.js';
import { effect } from '@preact/signals-core';
import { activePanel, simRunning, toggleSim } from '../store/appStore';

const NAV_ITEMS = [
  { id: 'fusion', icon: '⊕', label: 'Fusion', color: 'var(--accent-4)' },
  { id: 'nvsim', icon: '◇', label: 'NV-Sim', color: 'var(--accent)' },
  { id: 'csi', icon: '≋', label: 'CSI', color: 'var(--accent-2)' },
  { id: 'sar', icon: '◈', label: 'SAR', color: 'var(--accent-3)' },
];

@customElement('gg-rail')
export class GGRail extends LitElement {
  static styles = css`
    :host {
      display: flex;
      flex-direction: column;
      width: var(--rail-w, 56px);
      flex-shrink: 0;
      background: var(--bg-1);
      border-right: 1px solid var(--line);
      padding: 8px 6px;
      gap: 4px;
      align-items: center;
      z-index: 5;
    }

    .nav-btn {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 3px;
      width: 44px;
      height: 44px;
      border-radius: var(--radius-sm);
      border: 1px solid transparent;
      background: transparent;
      cursor: pointer;
      transition: all 0.15s var(--ease);
      color: var(--ink-3);
    }

    .nav-btn:hover {
      background: var(--bg-2);
      color: var(--ink);
      border-color: var(--line);
    }

    .nav-btn.active {
      background: var(--bg-3);
      border-color: var(--line-2);
      color: var(--ink);
    }

    .nav-icon {
      font-size: 16px;
      line-height: 1;
    }

    .nav-label {
      font-size: 8px;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
    }

    .spacer { flex: 1; }

    .sep {
      width: 28px;
      height: 1px;
      background: var(--line);
      margin: 4px 0;
    }

    /* Sim run button */
    .run-btn {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 3px;
      width: 44px;
      height: 44px;
      border-radius: 50%;
      border: none;
      cursor: pointer;
      transition: all 0.15s;
      font-size: 16px;
    }

    .run-btn.running {
      background: var(--accent);
      color: #1a0f00;
      box-shadow: 0 0 12px oklch(0.78 0.18 55 / 0.4);
    }

    .run-btn.paused {
      background: var(--bg-3);
      color: var(--ink-2);
      border: 1px solid var(--line-2);
    }

    .run-btn:hover { filter: brightness(1.1); }
  `;

  override connectedCallback() {
    super.connectedCallback();
    effect(() => {
      activePanel.value; simRunning.value;
      this.requestUpdate();
    });
  }

  override render() {
    const panel = activePanel.value;
    const running = simRunning.value;

    return html`
      ${NAV_ITEMS.map(item => html`
        <button
          class="nav-btn ${panel === item.id ? 'active' : ''}"
          title="${item.label}"
          style="${panel === item.id ? `color:${item.color};border-color:${item.color}30` : ''}"
          @click=${() => { activePanel.value = item.id as any; }}
        >
          <span class="nav-icon">${item.icon}</span>
          <span class="nav-label">${item.label}</span>
        </button>
      `)}

      <div class="sep"></div>
      <div class="spacer"></div>

      <!-- Play/Pause -->
      <button
        class="run-btn ${running ? 'running' : 'paused'}"
        title="${running ? 'Pause simulation' : 'Run simulation'}"
        @click=${toggleSim}
      >
        ${running ? '❚❚' : '▶'}
      </button>
    `;
  }
}
