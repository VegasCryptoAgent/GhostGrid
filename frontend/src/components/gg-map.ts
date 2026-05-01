/**
 * GhostGrid Map Component (placeholder for geo intelligence)
 */
import { LitElement, html, css } from 'lit';
import { customElement } from 'lit/decorators.js';

@customElement('gg-map')
export class GGMap extends LitElement {
  static styles = css`
    :host {
      display: block;
      height: 100%;
      width: 100%;
      background: var(--bg-0);
    }
  `;

  override render() {
    return html`<div style="padding:20px;color:var(--ink-3);font-size:11px">Map component</div>`;
  }
}
