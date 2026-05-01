/**
 * GhostGrid Main Application Entry Point
 */
import './index.css';
import { LitElement, html, css } from 'lit';
import { customElement } from 'lit/decorators.js';
import { effect } from '@preact/signals-core';
import {
  activePanel, sidebarOpen, theme, connectWS, pushLog,
  wsConnected, showGhostMurmur
} from './store/appStore';

// Import all components
import './components/gg-topbar';
import './components/gg-rail';
import './components/gg-scene';
import './components/gg-sidebar';
import './components/gg-console';
import './components/gg-vitals-panel';
import './components/gg-csi-panel';
import './components/gg-sar-panel';
import './components/gg-fusion-panel';
import './components/gg-ghost-murmur';
import './components/gg-map';

// Connect to backend WebSocket
const WS_URL = `ws://${location.hostname}:3001/ws`;
connectWS(WS_URL);
pushLog('info', 'GhostGrid v1.0 initializing...');

@customElement('gg-app')
export class GGApp extends LitElement {
  static styles = css`
    :host {
      display: flex;
      flex-direction: column;
      height: 100vh;
      width: 100vw;
      overflow: hidden;
      background: var(--bg-0);
      color: var(--ink);
      font-family: var(--sans);
    }

    .layout {
      display: flex;
      flex: 1;
      overflow: hidden;
    }

    .main-content {
      flex: 1;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      position: relative;
    }

    .workspace {
      flex: 1;
      display: grid;
      overflow: hidden;
      transition: grid-template-columns 0.25s ease;
    }

    .workspace.sidebar-open {
      grid-template-columns: 1fr 320px;
    }

    .workspace.sidebar-closed {
      grid-template-columns: 1fr 0px;
    }

    .center-area {
      display: flex;
      flex-direction: column;
      overflow: hidden;
      position: relative;
    }

    .scene-wrapper {
      flex: 1;
      min-height: 0;
      position: relative;
    }

    .bottom-bar {
      height: 220px;
      border-top: 1px solid var(--line);
      display: grid;
      grid-template-columns: 1fr 1fr;
      overflow: hidden;
    }

    .sidebar-wrapper {
      border-left: 1px solid var(--line);
      overflow: hidden;
    }

    .ghost-overlay {
      position: fixed;
      inset: 0;
      z-index: 100;
      background: rgba(0,0,0,0.8);
      backdrop-filter: blur(4px);
      display: flex;
      align-items: flex-start;
      justify-content: center;
      padding: 24px;
      overflow-y: auto;
    }

    .ghost-overlay:not(.visible) {
      display: none;
    }
  `;

  override connectedCallback() {
    super.connectedCallback();
    effect(() => {
      // Trigger re-render on signals
      activePanel.value; sidebarOpen.value; theme.value;
      wsConnected.value; showGhostMurmur.value;
      this.requestUpdate();
    });
  }

  override render() {
    const panel = activePanel.value;
    const sidebar = sidebarOpen.value;

    return html`
      <gg-topbar></gg-topbar>
      
      <div class="layout">
        <gg-rail></gg-rail>
        
        <div class="main-content">
          <div class="workspace ${sidebar ? 'sidebar-open' : 'sidebar-closed'}">
            <div class="center-area">
              <div class="scene-wrapper">
                ${this.renderPanel(panel)}
              </div>
              <div class="bottom-bar">
                <gg-vitals-panel></gg-vitals-panel>
                <gg-console></gg-console>
              </div>
            </div>
            
            <div class="sidebar-wrapper">
              <gg-sidebar></gg-sidebar>
            </div>
          </div>
        </div>
      </div>

      <!-- Ghost Murmur overlay -->
      <div class="ghost-overlay ${showGhostMurmur.value ? 'visible' : ''}">
        ${showGhostMurmur.value ? html`<gg-ghost-murmur></gg-ghost-murmur>` : ''}
      </div>
    `;
  }

  renderPanel(panel: string) {
    switch (panel) {
      case 'nvsim': return html`<gg-scene></gg-scene>`;
      case 'csi': return html`<gg-csi-panel></gg-csi-panel>`;
      case 'sar': return html`<gg-sar-panel></gg-sar-panel>`;
      case 'fusion': return html`<gg-fusion-panel></gg-fusion-panel>`;
      default: return html`<gg-fusion-panel></gg-fusion-panel>`;
    }
  }
}

// Mount app
const appEl = document.createElement('gg-app');
document.getElementById('app')!.appendChild(appEl);
