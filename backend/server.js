/**
 * GhostGrid Backend Server v2.0
 * Live RF/SAR/WiFi-CSI Sensing Platform
 *
 * Data sources (hybrid mode — live when available, sim fallback):
 *   ● ESP32 WiFi CSI   → MQTT broker (embedded Aedes) or Serial
 *   ● NV Magnetometer  → PicoScenes TCP / Nexmon UDP / Seeed UART / sim
 *   ● Copernicus SAR   → Sentinel-1 catalogue API + InSAR deformation
 *   ● RF Geolocation   → RTL-433 MQTT / SDR ZMQ / sim
 */

import 'dotenv/config';

import express from 'express';
import { createServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import cors from 'cors';
import { randomUUID } from 'crypto';

import { config } from './config.js';
import {
  initCSI, csiEmitter, csiStatus, liveCSIFrames,
  getLatestCSIFrame, handleCSIIngest
} from './csi-bridge.js';
import {
  initNV, nvEmitter, nvStatus,
  getLatestNVFrame, buildNVFrame, startNVSimulation
} from './nv-bridge.js';
import {
  initSAR, sarEmitter, sarStatus, liveSARData,
  getLatestSARFrame, buildSARFrame, startRFMQTTListener
} from './sar-bridge.js';

const app = express();
const httpServer = createServer(app);
const PORT = config.port;

// ── Middleware ─────────────────────────────────────────────────
app.use(cors({ origin: '*', methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'] }));
app.use(express.json({ limit: '2mb' }));

// ── WebSocket Server ───────────────────────────────────────────
const wss = new WebSocketServer({ server: httpServer, path: '/ws' });
const clients = new Map();

// ── Simulation state ───────────────────────────────────────────
const simState = {
  running: true,
  tick: 0,
  speed: 1.0,
  mode: config.dataMode,
};

// ── SAR targets (from config) ──────────────────────────────────
const SAR_TARGETS = config.copernicus.monitorTargets;

// ── Broadcast loop ─────────────────────────────────────────────
let broadcastInterval = null;

function getSensorConfig() {
  return {
    nvSensor: {
      type: 'NV-ensemble',
      crystal: 'synthetic-diamond',
      axis: config.nv.physics.axis,
      sensitivity: `${config.nv.physics.sensitivityPt} pT/√Hz`,
      bandwidth: '100 Hz',
      odmrFreq: config.nv.physics.odmrFreqMHz * 1e6,
      transport: nvStatus.transport,
      connected: nvStatus.connected,
      status: nvStatus.connected ? 'live' : 'simulated',
    },
    csiNodes: buildCSINodeConfig(),
    sarMission: {
      satellite: 'Sentinel-1A',
      constellation: 'Copernicus',
      revisit: '6 days',
      frequency: '5.405 GHz (C-band)',
      polarization: 'VV+VH',
      status: sarStatus.connected ? 'live' : 'simulated',
      lastPoll: sarStatus.lastPoll,
    },
    dataMode: config.dataMode,
    hardware: {
      csi: csiStatus,
      nv: { transport: nvStatus.transport, connected: nvStatus.connected, packetsRx: nvStatus.packetsRx },
      sar: { connected: sarStatus.connected, dataMode: sarStatus.dataMode },
    },
  };
}

function buildCSINodeConfig() {
  const staticNodes = [
    { id: 'csi-01', ssid: 'GhostGrid-Sensor-01', channel: 6, band: '2.4GHz', antennas: 3, rssi: -42 },
    { id: 'csi-02', ssid: 'GhostGrid-Sensor-02', channel: 11, band: '2.4GHz', antennas: 3, rssi: -58 },
    { id: 'csi-03', ssid: 'GhostGrid-Sensor-03', channel: 36, band: '5GHz', antennas: 3, rssi: -51 },
  ];

  // Merge with live node status
  return staticNodes.map(n => {
    const live = csiStatus.nodesOnline.get(n.id);
    return {
      ...n,
      status: live?.online ? 'live' : 'simulated',
      rssi: live?.rssi ?? n.rssi,
      packetsRx: live?.packetsRx ?? 0,
      lastSeen: live?.lastSeen ?? null,
    };
  });
}

// ── CSI simulation fallback ────────────────────────────────────
function simCSIFrame() {
  const t = Date.now() / 1000;
  const numSubcarriers = config.esp32.processing.numSubcarriers;
  const numAntennas = config.esp32.processing.numAntennas;

  const csiMatrix = Array.from({ length: numAntennas }, (_, ant) =>
    Array.from({ length: numSubcarriers }, (_, sc) => {
      const freqOffset = (sc - 26) * 312.5e3;
      const doppler = 2.0 * Math.sin(2 * Math.PI * 1.2 * t + ant * 0.5);
      const bodyAtten = -15 - 5 * Math.sin(2 * Math.PI * 0.25 * t);
      const amp = Math.pow(10, (bodyAtten + doppler * 0.5) / 20) + 0.01 * (Math.random() - 0.5);
      const phase = 2 * Math.PI * freqOffset * 10e-9 + doppler * 0.1 + Math.PI * ant * 0.3;
      return { amp: parseFloat(amp.toFixed(4)), phase: parseFloat(phase.toFixed(3)) };
    })
  );

  const motionMagnitude = Math.abs(2.0 * Math.sin(2 * Math.PI * 1.2 * t));
  const personCount = motionMagnitude > 0.3 ? 1 : 0;

  return {
    timestamp: Date.now(),
    type: 'csi',
    source: 'sim',
    metadata: { ssid: 'GhostGrid-Sensor-01', bssid: 'aa:bb:cc:dd:ee:ff', channel: 6, bandwidth: 20, numSubcarriers, numAntennas },
    csiMatrix,
    features: {
      motionMagnitude: parseFloat(motionMagnitude.toFixed(3)),
      personCount,
      heartRate: 72 + 2 * Math.sin(0.15 * t),
      breathRate: 15 + Math.sin(0.08 * t),
      activityClass: personCount > 0 ? 'stationary' : 'empty',
      reIdentScore: personCount > 0 ? parseFloat((0.82 + 0.1 * Math.random()).toFixed(2)) : 0,
    },
    pose: personCount > 0 ? simPoseKeypoints(t) : null,
  };
}

function simPoseKeypoints(t) {
  const baseX = 0.5 + 0.05 * Math.sin(0.3 * t);
  const breathOff = 0.02 * Math.sin(2 * Math.PI * 0.25 * t);
  return [
    { name: 'nose', x: baseX, y: 0.30, conf: 0.95 },
    { name: 'left_shoulder', x: baseX - 0.08, y: 0.40 + breathOff, conf: 0.88 },
    { name: 'right_shoulder', x: baseX + 0.08, y: 0.40 + breathOff, conf: 0.88 },
    { name: 'left_hip', x: baseX - 0.06, y: 0.60, conf: 0.82 },
    { name: 'right_hip', x: baseX + 0.06, y: 0.60, conf: 0.82 },
    { name: 'left_knee', x: baseX - 0.08, y: 0.73, conf: 0.75 },
    { name: 'right_knee', x: baseX + 0.08, y: 0.73, conf: 0.75 },
  ];
}

// ── SAR simulation fallback ────────────────────────────────────
function simSARFrame() {
  const t = Date.now() / 1000;
  return {
    timestamp: Date.now(),
    type: 'sar',
    source: 'sim',
    mission: 'Sentinel-1A',
    pass: 'DESC_ORBIT_123',
    polarization: 'VV',
    incidenceAngle: 34.2,
    resolution: { range: 5, azimuth: 20 },
    targets: SAR_TARGETS.map(target => ({
      ...target,
      deformation: {
        los: parseFloat((Math.sin(t * 0.01 + target.lat) * 12).toFixed(2)),
        rate: parseFloat((Math.cos(t * 0.005 + target.lon) * 2.5).toFixed(2)),
        coherence: parseFloat((0.82 + 0.1 * Math.sin(t * 0.02)).toFixed(3)),
        alert: Math.abs(Math.sin(t * 0.01 + target.lat) * 12) > 8,
        dataSource: 'sim',
      },
      backscatter: parseFloat((-12 + 3 * Math.sin(t * 0.008 + target.lat * 10)).toFixed(2)),
    })),
    rfEmitters: simRFEmitters(t),
    catalogue: { connected: false, dataMode: 'sim' },
  };
}

function simRFEmitters(t) {
  return [
    { id: 'ism-433-01', lat: 37.42 + 0.001 * Math.sin(t * 0.1), lon: -122.08 + 0.001 * Math.cos(t * 0.1), freq: 433.92e6, power: -45 + 3 * Math.sin(t * 0.2), type: 'IoT_sensor', confidence: 0.91 },
    { id: 'wifi-ap-01', lat: 37.39 + 0.002 * Math.cos(t * 0.07), lon: -122.05 + 0.002 * Math.sin(t * 0.07), freq: 2.4e9, power: -35 + 5 * Math.cos(t * 0.15), type: 'WiFi_AP', confidence: 0.97 },
    { id: 'lora-01', lat: 37.44 + 0.0015 * Math.sin(t * 0.05), lon: -122.12 + 0.0015 * Math.cos(t * 0.05), freq: 915e6, power: -55 + 2 * Math.random(), type: 'LoRa', confidence: 0.85 },
  ];
}

// ── Vitals history buffer ──────────────────────────────────────
const vitalsHistory = [];
function appendVitalsHistory(nvFrame) {
  vitalsHistory.push({
    ts: nvFrame.timestamp,
    heartRate: nvFrame.vitals.heartRate,
    breathRate: nvFrame.vitals.breathRate,
    pAlive: nvFrame.vitals.pAlive,
    bMag: nvFrame.bMag,
  });
  if (vitalsHistory.length > 3600) vitalsHistory.shift();
}

// ── 30fps broadcast ────────────────────────────────────────────
function startBroadcast() {
  if (broadcastInterval) clearInterval(broadcastInterval);

  broadcastInterval = setInterval(() => {
    if (!simState.running) return;
    simState.tick++;

    // Get best available NV frame
    const nvFrame = getLatestNVFrame() || (() => {
      // If NV bridge hasn't produced a frame yet (still initialising), generate one
      const t = Date.now() / 1000;
      const noise = () => (Math.random() - 0.5) * 0.9;
      const bPt = [noise(), noise(), noise()];
      return buildNVFrame(bPt);
    })();

    // Get best available CSI frame
    const csiFrame = getLatestCSIFrame(simCSIFrame);

    // SAR at lower rate (every ~500ms)
    const sarFrame = simState.tick % 15 === 0
      ? getLatestSARFrame(simSARFrame)
      : null;

    // Track vitals
    if (nvFrame) appendVitalsHistory(nvFrame);

    const payload = JSON.stringify({
      type: 'frame',
      nv: nvFrame,
      csi: csiFrame,
      sar: sarFrame,
      simMode: config.dataMode,
      tick: simState.tick,
      hardware: {
        csiLive: csiStatus.mqttConnected || csiStatus.serialConnected,
        nvLive: nvStatus.connected,
        sarLive: sarStatus.connected,
        nodesOnline: csiStatus.nodesOnline.size,
      },
    });

    for (const [, client] of clients) {
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(payload);
      }
    }
  }, 33);
}

// ── WebSocket connection handler ───────────────────────────────
wss.on('connection', (ws, req) => {
  const clientId = randomUUID();
  clients.set(clientId, { ws, connectedAt: Date.now() });
  console.log(`[WS] Client: ${clientId.slice(0, 8)} (${clients.size} total)`);

  ws.send(JSON.stringify({
    type: 'init',
    clientId,
    simState,
    sarTargets: SAR_TARGETS,
    sensors: getSensorConfig(),
    serverTime: Date.now(),
    dataMode: config.dataMode,
    hardware: {
      csiLive: csiStatus.mqttConnected || csiStatus.serialConnected,
      nvLive: nvStatus.connected,
      sarLive: sarStatus.connected,
      mqttBrokerRunning: csiStatus.mqttBrokerRunning,
      mqttPort: config.esp32.embeddedBroker.port,
    },
  }));

  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data.toString());
      switch (msg.type) {
        case 'sim:run':
          simState.running = true;
          broadcastControl({ type: 'sim:state', running: true });
          break;
        case 'sim:pause':
          simState.running = false;
          broadcastControl({ type: 'sim:state', running: false });
          break;
        case 'sim:speed':
          simState.speed = Math.max(0.25, Math.min(4.0, msg.speed));
          break;
        case 'ping':
          ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
          break;
      }
    } catch {}
  });

  ws.on('close', () => {
    clients.delete(clientId);
    console.log(`[WS] Disconnected: ${clientId.slice(0, 8)} (${clients.size} remaining)`);
  });
  ws.on('error', () => clients.delete(clientId));
});

function broadcastControl(payload) {
  const data = JSON.stringify(payload);
  for (const [, c] of clients) {
    if (c.ws.readyState === WebSocket.OPEN) c.ws.send(data);
  }
}

// ── REST API ───────────────────────────────────────────────────

app.get('/api/health', (req, res) => res.json({
  status: 'ok', version: '2.0.0', platform: 'GhostGrid',
  uptime: process.uptime(), clients: clients.size, simState,
  hardware: {
    csi: { mqttConnected: csiStatus.mqttConnected, brokerRunning: csiStatus.mqttBrokerRunning, nodesOnline: csiStatus.nodesOnline.size, packetsRx: csiStatus.totalPacketsRx },
    nv: { transport: nvStatus.transport, connected: nvStatus.connected, packetsRx: nvStatus.packetsRx },
    sar: { connected: sarStatus.connected, dataMode: sarStatus.dataMode, lastPoll: sarStatus.lastPoll },
  },
  timestamp: Date.now(),
}));

app.get('/api/sensors', (req, res) => res.json(getSensorConfig()));

app.get('/api/nv/frame', (req, res) => res.json(getLatestNVFrame() || {}));

app.get('/api/csi/frame', (req, res) => res.json(getLatestCSIFrame(simCSIFrame)));

app.get('/api/sar/frame', (req, res) => res.json(getLatestSARFrame(simSARFrame)));

app.get('/api/sar/targets', (req, res) => res.json(SAR_TARGETS));

app.get('/api/vitals/history', (req, res) => {
  const limit = Math.min(parseInt(req.query.limit) || 600, 3600);
  res.json(vitalsHistory.slice(-limit));
});

app.get('/api/rf/emitters', (req, res) => res.json({
  source: sarStatus.connected ? 'live' : 'simulated',
  timestamp: Date.now(),
  emitters: getLatestSARFrame(simSARFrame)?.rfEmitters || simRFEmitters(Date.now() / 1000),
}));

app.get('/api/sar/copernicus/search', async (req, res) => {
  const { lat = 37.82, lon = -122.48, days = 30 } = req.query;
  const target = { id: 'search', name: 'User search', lat: parseFloat(lat), lon: parseFloat(lon), radiusKm: 50 };
  try {
    const { searchCatalogue } = await import('./sar-bridge.js').catch(() => ({ searchCatalogue: null }));
    const products = liveSARData.latestProducts.filter(p =>
      Math.abs((p.targetLat || 0) - parseFloat(lat)) < 1
    );
    res.json({ source: sarStatus.connected ? 'Copernicus Data Space' : 'simulated', results: products.length, products });
  } catch (err) {
    res.json({ source: 'simulated', error: err.message, products: liveSARData.latestProducts.slice(0, 5) });
  }
});

app.get('/api/sar/products', (req, res) => res.json({
  source: sarStatus.dataMode,
  connected: sarStatus.connected,
  lastPoll: sarStatus.lastPoll,
  products: liveSARData.latestProducts,
}));

// ── CSI ingest endpoints ───────────────────────────────────────

// POST from any HTTP-capable ESP32 firmware
app.post('/api/csi/ingest', handleCSIIngest);
app.post('/api/csi/ingest/:nodeId', handleCSIIngest);

// GET node status
app.get('/api/csi/nodes', (req, res) => res.json({
  mqttConnected: csiStatus.mqttConnected,
  brokerRunning: csiStatus.mqttBrokerRunning,
  mqttPort: config.esp32.embeddedBroker.port,
  serialConnected: csiStatus.serialConnected,
  nodes: Object.fromEntries(csiStatus.nodesOnline),
  totalPacketsRx: csiStatus.totalPacketsRx,
}));

// Sim control
app.post('/api/sim/control', (req, res) => {
  const { action, speed, mode } = req.body;
  if (action === 'run') simState.running = true;
  if (action === 'pause') simState.running = false;
  if (speed) simState.speed = Math.max(0.25, Math.min(4.0, speed));
  if (mode) simState.mode = mode;
  res.json({ ok: true, simState });
});

app.get('/api/persons', (req, res) => {
  const csi = getLatestCSIFrame(simCSIFrame);
  const nv = getLatestNVFrame();
  res.json({
    timestamp: Date.now(),
    detections: (csi?.features?.personCount || 0) > 0 ? [{
      id: 'person-001',
      confidence: csi.features.reIdentScore,
      vitals: { heartRate: nv?.vitals?.heartRate || csi.features.heartRate, breathRate: nv?.vitals?.breathRate || csi.features.breathRate },
      pose: csi.pose,
      activity: csi.features.activityClass,
    }] : [],
  });
});

// ── Startup ────────────────────────────────────────────────────
async function startup() {
  console.log(`
╔══════════════════════════════════════════╗
║          GhostGrid Intelligence v2        ║
║    RF/SAR/WiFi-CSI Sensing Platform       ║
╠══════════════════════════════════════════╣
║  HTTP  → http://localhost:${PORT}           ║
║  WS    → ws://localhost:${PORT}/ws          ║
║  Mode  → ${(config.dataMode + ' (hybrid auto-fallback)').padEnd(30)}  ║
╚══════════════════════════════════════════╝
  `);

  // Initialise all bridges in parallel
  await Promise.all([
    initCSI(config.esp32),
    initNV(config.nv),
    initSAR(),
  ]);

  // Start broadcast loop
  startBroadcast();

  // Start server
  httpServer.listen(PORT, () => {
    console.log(`\n[GhostGrid] Ready on http://localhost:${PORT}`);
    console.log(`[GhostGrid] MQTT broker on :${config.esp32.embeddedBroker.port} (ESP32 connect target)`);
    console.log(`[GhostGrid] Data mode: ${config.dataMode} — live hardware auto-detected, sim fallback active`);
  });
}

startup();
export default app;
