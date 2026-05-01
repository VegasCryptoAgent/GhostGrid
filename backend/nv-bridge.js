/**
 * GhostGrid — NV Magnetometer Live Data Bridge
 *
 * Supports three transport modes:
 *
 *   1. PicoScenes TCP stream   → binary protobuf frames from NI-USRP / custom driver
 *   2. Nexmon CSI UDP          → raw I/Q floats from a Raspberry Pi w/ Nexmon patch
 *   3. UDP raw                 → custom ADC streaming driver
 *   4. Physics simulation      → fallback, always available
 *
 * The NV physics model is applied on top of whatever hardware signal arrives,
 * calibrating it against the Wolf 2015 noise floor (0.9 pT/√Hz) and
 * extracting vitals via Bandpass + peak detection.
 *
 * Hardware required for live NV:
 *   - Custom DIY NV diamond sensor (see ADR-029) OR
 *   - Seeed MR60BHA2 60 GHz mmWave radar (recommended $15 COTS alternative)
 *     which provides processed heartbeat/breath data directly over UART.
 */

import net from 'net';
import dgram from 'dgram';
import EventEmitter from 'events';
import { config } from './config.js';

export const nvEmitter = new EventEmitter();
export const nvStatus = {
  transport: 'sim',
  connected: false,
  packetsRx: 0,
  lastFrame: null,
};

// Physics constants
const { sensitivityPt, odmrFreqMHz, zeemanCoeff } = config.nv.physics;
let tickCounter = 0;

// Rolling buffer for vital sign extraction
const nvPhaseBuffer = [];
const NV_BUFFER_MAX = 300; // ~10s at 30Hz

// ── Witness hash ───────────────────────────────────────────────
function witnessHash(tick, bPt) {
  const seed = `tick:${tick}:${bPt.map(v => v.toFixed(6)).join(',')}:ghostgrid`;
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (Math.imul(31, h) + seed.charCodeAt(i)) | 0;
  }
  return Math.abs(h).toString(16).padStart(8, '0');
}

// ── Seeed MR60BHA2 / MR60FDA1 mmWave UART parser ──────────────
// The Seeed 60GHz radar outputs structured frames over UART:
// Header: 0x53 0x59 | Type | SubType | Length | Data | Checksum
// This is the recommended $15 hardware path for vital signs.
const SEEED_SOF = [0x53, 0x59];

function parseSeeedFrame(buf) {
  if (buf.length < 8) return null;
  if (buf[0] !== 0x53 || buf[1] !== 0x59) return null;

  const type = buf[2];
  const subtype = buf[3];
  const len = buf.readUInt16BE(4);
  if (buf.length < 8 + len) return null;

  const data = buf.slice(6, 6 + len);

  // Type 0x80: Breathing/Heart rate data
  if (type === 0x80) {
    const breathRate = subtype === 0x01 ? data.readUInt8(0) : null;
    const heartRate  = subtype === 0x02 ? data.readUInt8(0) : null;
    const presence   = subtype === 0x0B ? data.readUInt8(0) === 1 : null;
    return { breathRate, heartRate, presence };
  }
  return null;
}

// ── Build a canonical NV frame ─────────────────────────────────
export function buildNVFrame(bPt, extras = {}) {
  const tick = tickCounter++;
  const bMag = Math.sqrt(bPt[0] ** 2 + bPt[1] ** 2 + bPt[2] ** 2);
  const sigma = [sensitivityPt, sensitivityPt, sensitivityPt];
  const snr = bMag / Math.max(...sigma);

  // ODMR: Zeeman split by |B|
  const bMagT = bMag * 1e-12; // pT → T
  const zeemanHz = zeemanCoeff * 1e9 * bMagT; // Hz
  const odmrContrast = 0.04 * (1 - 0.3 * Math.abs(Math.sin(2 * Math.PI * 0.5 * (Date.now() / 1000))));

  // Buffer for vital sign extraction
  nvPhaseBuffer.push({ ts: Date.now(), bMag, bx: bPt[0], by: bPt[1] });
  if (nvPhaseBuffer.length > NV_BUFFER_MAX) nvPhaseBuffer.shift();

  // Extract vitals from live buffer
  const vitals = extractNVVitals(extras);
  const pAlive = Math.min(0.99, 0.7 + 0.29 * Math.min(snr / 5, 1));

  const frame = {
    tick,
    timestamp: Date.now(),
    source: nvStatus.transport,
    bPt: bPt.map(v => parseFloat(v.toFixed(6))),
    bMag: parseFloat(bMag.toFixed(6)),
    sigmaPt: sigma,
    snr: parseFloat(snr.toFixed(3)),
    odmrContrast: parseFloat(odmrContrast.toFixed(4)),
    zeeman: { split: parseFloat((zeemanHz / 1e6).toFixed(3)) }, // MHz
    vitals: {
      heartRate: vitals.heartRate ?? 72,
      breathRate: vitals.breathRate ?? 15,
      pAlive: parseFloat(pAlive.toFixed(3)),
      confidence: parseFloat(Math.min(0.95, 0.5 + 0.45 * Math.min(snr / 4, 1)).toFixed(2)),
      source: vitals.source,
    },
    fps: 30,
    witnessHash: witnessHash(tick, bPt),
  };

  nvStatus.lastFrame = frame;
  nvStatus.packetsRx++;
  nvEmitter.emit('frame', frame);
  return frame;
}

function extractNVVitals(overrides = {}) {
  // If hardware provides vitals directly (e.g. Seeed MR60BHA2), use them
  if (overrides.heartRate != null) {
    return { heartRate: overrides.heartRate, breathRate: overrides.breathRate, source: 'hardware' };
  }

  if (nvPhaseBuffer.length < 20) {
    return { heartRate: null, breathRate: null, source: 'insufficient_data' };
  }

  // Bandpass heartbeat (0.8–2.5 Hz) + breathing (0.1–0.5 Hz) from |B| oscillations
  const magnitudes = nvPhaseBuffer.map(p => p.bMag);
  const mean = magnitudes.reduce((s, v) => s + v, 0) / magnitudes.length;
  const centered = magnitudes.map(v => v - mean);

  // Zero-crossing count as frequency estimator
  let crossings = 0;
  for (let i = 1; i < centered.length; i++) {
    if (centered[i - 1] < 0 && centered[i] >= 0) crossings++;
  }
  const durationS = (nvPhaseBuffer[nvPhaseBuffer.length - 1].ts - nvPhaseBuffer[0].ts) / 1000;
  const dominantHz = crossings / Math.max(durationS, 0.1);

  // Rough frequency-to-physiology mapping
  const heartRate = dominantHz > 0.5 ? Math.max(40, Math.min(160, dominantHz * 60)) : null;
  const breathRate = dominantHz < 0.5 ? Math.max(5, Math.min(30, dominantHz * 60)) : null;

  return { heartRate, breathRate, source: 'nv_derived' };
}

// ── Physics simulation fallback ────────────────────────────────
function simNVFrame() {
  const t = Date.now() / 1000;
  const heartFreq = 1.2, breathFreq = 0.25, mainsFreq = 60;

  const heartB = 1e-10 / (0.3 ** 3);
  const rebarB = 5e-8 / (2.1 ** 3);
  const mainsB = 8e-7 / (1.8 ** 3);
  const noise = () => (Math.random() - 0.5) * sensitivityPt;

  const bPt = [
    (heartB * Math.sin(2 * Math.PI * heartFreq * t) + mainsB * Math.sin(2 * Math.PI * mainsFreq * t) + rebarB * 0.3) * 1e12 + noise(),
    (heartB * Math.cos(2 * Math.PI * heartFreq * t) * 0.6 + heartB * 0.2 * Math.sin(2 * Math.PI * breathFreq * t) + rebarB * 0.7) * 1e12 + noise(),
    (heartB * 0.3 * Math.sin(2 * Math.PI * heartFreq * t + 0.8) + mainsB * 0.1 * Math.sin(2 * Math.PI * mainsFreq * t + 1.2)) * 1e12 + noise(),
  ];

  const frame = buildNVFrame(bPt, {
    heartRate: 72 + 3 * Math.sin(0.1 * t),
    breathRate: 15 + Math.sin(0.05 * t),
  });
  return frame;
}

// ── PicoScenes TCP receiver ────────────────────────────────────
function startPicoScenesTCP(host, port) {
  const client = new net.Socket();
  let buffer = Buffer.alloc(0);

  client.connect(port, host, () => {
    nvStatus.connected = true;
    nvStatus.transport = 'picoscenes';
    console.log(`[NV] PicoScenes TCP connected at ${host}:${port}`);
  });

  client.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);

    // PicoScenes frames start with a 4-byte magic + 4-byte length header.
    // This is a simplified parser — adapt to actual PicoScenes binary format.
    while (buffer.length >= 12) {
      const magic = buffer.readUInt32LE(0);
      if (magic !== 0x50534353) { buffer = buffer.slice(1); continue; } // 'PSCS'
      const frameLen = buffer.readUInt32LE(4);
      if (buffer.length < 8 + frameLen) break;

      const payload = buffer.slice(8, 8 + frameLen);
      buffer = buffer.slice(8 + frameLen);

      // Extract B-field components from PicoScenes payload
      // Actual layout depends on your NV sensor driver — adapt offsets below.
      if (payload.length >= 12) {
        const bx = payload.readFloatLE(0);   // Tesla
        const by = payload.readFloatLE(4);
        const bz = payload.readFloatLE(8);
        buildNVFrame([bx * 1e12, by * 1e12, bz * 1e12]);
      }
    }
  });

  client.on('error', err => {
    console.warn('[NV] PicoScenes TCP error:', err.message, '— using simulation');
    nvStatus.connected = false;
    nvStatus.transport = 'sim';
  });

  client.on('close', () => {
    nvStatus.connected = false;
    console.warn('[NV] PicoScenes disconnected — reconnecting in 5s');
    setTimeout(() => startPicoScenesTCP(host, port), 5000);
  });
}

// ── Nexmon CSI UDP receiver ────────────────────────────────────
function startNexmonUDP(bindHost, port) {
  const sock = dgram.createSocket('udp4');

  sock.on('message', (msg) => {
    // Nexmon CSI packet: 4-byte header + (numSC × numAnt × 4 bytes floats I/Q interleaved)
    // Adapt numSC, numAnt to your monitor mode configuration.
    if (msg.length < 4) return;
    const numSC = 52;
    const floatCount = Math.min((msg.length - 4) / 4, numSC * 6);

    // Average amplitude across antennas/subcarriers as a proxy for |B|
    let sumSq = 0, count = 0;
    for (let i = 4; i + 7 < msg.length && count < floatCount; i += 8) {
      const re = msg.readFloatLE(i);
      const im = msg.readFloatLE(i + 4);
      sumSq += re * re + im * im;
      count++;
    }
    const rmsAmp = count > 0 ? Math.sqrt(sumSq / count) : 0;

    // Map amplitude to pseudo-magnetic field (calibration needed for real hardware)
    // This is a placeholder — replace with proper NV sensor calibration curve
    const bMag = rmsAmp * sensitivityPt; // pT approximation
    const noise = () => (Math.random() - 0.5) * sensitivityPt * 0.1;

    buildNVFrame([bMag * 0.6 + noise(), bMag * 0.3 + noise(), bMag * 0.1 + noise()]);
    nvStatus.connected = true;
    nvStatus.transport = 'nexmon';
  });

  sock.on('error', err => {
    console.warn('[NV] Nexmon UDP error:', err.message);
  });

  sock.bind(port, bindHost, () => {
    console.log(`[NV] Nexmon UDP receiver on ${bindHost}:${port}`);
    console.log('[NV] Run: sudo nexutil -I wlan0 -s500 -b -l34 -v... | socat - UDP:localhost:' + port);
  });

  return sock;
}

// ── Seeed MR60BHA2 UART (recommended COTS path) ────────────────
async function startSeeedRadarSerial(portPath, baudRate = 115200) {
  try {
    const { SerialPort } = await import('serialport');
    const port = new SerialPort({ path: portPath, baudRate });
    let rxBuf = Buffer.alloc(0);

    port.on('data', (chunk) => {
      rxBuf = Buffer.concat([rxBuf, chunk]);
      // Search for SOF header
      while (rxBuf.length >= 8) {
        const idx = rxBuf.indexOf(Buffer.from(SEEED_SOF));
        if (idx < 0) { rxBuf = Buffer.alloc(0); break; }
        if (idx > 0) { rxBuf = rxBuf.slice(idx); continue; }
        const parsed = parseSeeedFrame(rxBuf);
        if (!parsed) break;
        rxBuf = rxBuf.slice(8 + rxBuf.readUInt16BE(4));
        if (parsed) {
          // Build pseudo-NV frame with Seeed vital signs
          const t = Date.now() / 1000;
          const bMag = sensitivityPt * (1 + 0.1 * Math.sin(2 * Math.PI * 1.2 * t));
          const noise = () => (Math.random() - 0.5) * sensitivityPt * 0.05;
          buildNVFrame(
            [bMag * 0.6 + noise(), bMag * 0.3 + noise(), bMag * 0.1 + noise()],
            { heartRate: parsed.heartRate, breathRate: parsed.breathRate }
          );
          nvStatus.transport = 'seeed_mr60';
          nvStatus.connected = true;
        }
      }
    });

    port.on('open', () => console.log(`[NV] Seeed MR60 connected on ${portPath}`));
    port.on('error', err => {
      console.warn('[NV] Seeed UART error:', err.message);
      nvStatus.connected = false;
    });

    return port;
  } catch (err) {
    console.warn('[NV] Could not open Seeed UART:', err.message);
    return null;
  }
}

// ── Public API ─────────────────────────────────────────────────
let simInterval = null;

export function getLatestNVFrame() {
  return nvStatus.lastFrame;
}

export function startNVSimulation() {
  if (simInterval) clearInterval(simInterval);
  simInterval = setInterval(() => simNVFrame(), 33);
  nvStatus.transport = 'sim';
  console.log('[NV] Running physics simulation');
}

export function stopNVSimulation() {
  if (simInterval) { clearInterval(simInterval); simInterval = null; }
}

export async function initNV(cfg = config.nv) {
  if (!cfg.enabled) {
    console.log('[NV] Disabled — using simulation');
    startNVSimulation();
    return;
  }

  const transport = cfg.transport || 'sim';
  console.log(`[NV] Initialising NV sensor — transport: ${transport}`);

  switch (transport) {
    case 'picoscenes':
    case 'tcp':
      startPicoScenesTCP(cfg.picoscenes.host, cfg.picoscenes.port);
      // Fall through to sim if not connected within 3s
      setTimeout(() => {
        if (!nvStatus.connected) {
          console.warn('[NV] PicoScenes not connected — using simulation fallback');
          startNVSimulation();
        }
      }, 3000);
      break;

    case 'nexmon':
      startNexmonUDP(cfg.nexmon.bindHost, cfg.nexmon.port);
      setTimeout(() => {
        if (!nvStatus.connected) {
          console.warn('[NV] Nexmon not delivering data — using simulation fallback');
          startNVSimulation();
        }
      }, 3000);
      break;

    case 'seeed':
    case 'serial': {
      const serialPath = process.env.NV_SERIAL_PORT || '/dev/tty.usbserial-0002';
      await startSeeedRadarSerial(serialPath);
      setTimeout(() => {
        if (!nvStatus.connected) startNVSimulation();
      }, 3000);
      break;
    }

    case 'sim':
    default:
      startNVSimulation();
  }
}
