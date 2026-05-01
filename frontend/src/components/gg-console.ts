/**
 * GhostGrid Console / Log Panel
 */
import { LitElement, html, css } from 'lit';
import { customElement } from 'lit/decorators.js';
import { effect } from '@preact/signals-core';
import { logEntries, witnessHash, simTick, pushLog } from '../store/appStore';

@customElement('gg-console')
export class GGConsole extends LitElement {
  static styles = css`
    :host {
      display: flex;
      flex-direction: column;
      background: var(--bg-0);
      overflow: hidden;
      font-family: var(--mono);
      font-size: 10.5px;
    }

    .header {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 10px;
      border-bottom: 1px solid var(--line);
      flex-shrink: 0;
    }

    .title {
      font-size: 9px;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--ink-3);
      font-weight: 600;
    }

    .clear-btn {
      margin-left: auto;
      font-size: 9px;
      color: var(--ink-4);
      cursor: pointer;
      background: none;
      border: none;
      font-family: var(--mono);
    }
    .clear-btn:hover { color: var(--ink-2); }

    .witness {
      font-size: 9px;
      color: var(--ink-4);
      display: flex;
      align-items: center;
      gap: 4px;
    }

    .witness .hash {
      font-family: var(--mono);
      color: var(--accent-2);
      font-size: 9px;
    }

    .log-list {
      flex: 1;
      overflow-y: auto;
      padding: 4px 6px;
    }

    .log-entry {
      display: flex;
      gap: 8px;
      align-items: baseline;
      padding: 1.5px 4px;
      border-radius: 3px;
      line-height: 1.4;
    }

    .log-entry:hover { background: var(--bg-2); }

    .log-ts {
      color: var(--ink-4);
      font-size: 9px;
      flex-shrink: 0;
      min-width: 50px;
    }

    .log-lvl {
      font-size: 9px;
      font-weight: 700;
      flex-shrink: 0;
      min-width: 28px;
    }

    .log-lvl.info { color: var(--accent-2); }
    .log-lvl.warn { color: var(--accent); }
    .log-lvl.err { color: var(--danger); }
    .log-lvl.dbg { color: var(--ink-4); }

    .log-msg {
      color: var(--ink-2);
      word-break: break-word;
    }

    .log-lvl.err + .log-msg { color: var(--danger); }
    .log-lvl.warn + .log-msg { color: oklch(0.85 0.15 65); }
  `;

  override connectedCallback() {
    super.connectedCallback();
    effect(() => {
      logEntries.value; witnessHash.value; simTick.value;
      this.requestUpdate();
    });
    // Auto scroll to bottom
    effect(() => {
      logEntries.value;
      requestAnimationFrame(() => {
        const list = this.renderRoot.querySelector('.log-list');
        if (list) list.scrollTop = list.scrollHeight;
      });
    });
  }

  private formatTime(ts: number): string {
    const d = new Date(ts);
    return `${d.getHours().toString().padStart(2,'0')}:${d.getMinutes().toString().padStart(2,'0')}:${d.getSeconds().toString().padStart(2,'0')}`;
  }

  override render() {
    const entries = logEntries.value;
    const hash = witnessHash.value;
    const tick = simTick.value;

    return html`
      <div class="header">
        <span class="title">Console</span>
        <div class="witness">
          <span>TICK ${tick.toString(16).toUpperCase().padStart(4,'0')}</span>
          <span>·</span>
          <span>SHA</span>
          <span class="hash">${hash || '--------'}</span>
        </div>
        <button class="clear-btn" @click=${() => { logEntries.value = []; }}>CLR</button>
      </div>

      <div class="log-list">
        ${entries.map(e => html`
          <div class="log-entry">
            <span class="log-ts">${this.formatTime(e.ts)}</span>
            <span class="log-lvl ${e.level}">${e.level.toUpperCase()}</span>
            <span class="log-msg">${e.msg}</span>
          </div>
        `)}
      </div>
    `;
  }
}
