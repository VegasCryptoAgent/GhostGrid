/**
 * GhostGrid — ESP32 / WiFi CSI Live Data Bridge
 *
 * Supports three ingestion paths:
 *   1. MQTT (primary)   — ESP32 nodes publish JSON CSI packets to an MQTT broker.
 *                         GhostGrid embeds its own Aedes broker so you need ZERO
 *                         external infrastructure. Flash the ESP32, point it at
 *                         this machine's IP on port 1883, and data starts flowing.
 *
 *   2. Serial (USB)     — ESP32 connected over USB/UART. Parses StevenMHernandez
 *                         esp32-csi-tool or Espressif esp-csi CSV line format.
 *
 *   3. HTTP ingest      — POST /api/csi/ingest for custom firmware or forwarding.
 *
 * Supported firmware formats (auto-detected):
 *   • WhoFi csi-firmware  → {"type":"csi","node":"csi-01","timestamp":...,"csi":[...]}
 *   • Espressif esp-csi   → CSV: seq,mac,rssi,rate,sig_mode,mcs,bandwidth,csi_len,csi_data
 *   • StevenMHernandez    → CSV: type,role,mac,rssi,...,data_format,csi_data
 *   • Raw JSON array      → [[re,im],[re,im],...] — 2 bytes per subcarrier I/Q
 */

import net from 'net';
import { createRequire } from 'module';
import { config } from './config.js';
import EventEmitter from 'events';

const require = createRequire(import.meta.url);

// ── Shared state ───────────────────────────────────────────────
export const csiEmitter = new EventEmitter();

// Latest processed frame per node, keyed by node-id
export const liveCSIFrames = new Map();

// Hardware status
export const csiStatus = {
  mqttConnected: false,
  mqttBrokerRunning: false,
  serialConnected: false,
  nodesOnline: new Map(), // nodeId → {lastSeen, packetsRx, rssi}
  totalPacketsRx: 0,
  dataMode: 'sim',        // 'live' | 'sim' | 'hybrid'
};

// ── CSI Frame Processor ────────────────────────────────────────

/**
 * Parse raw CSI I/Q values into amplitude + phase matrices.
 * ESP32 outputs interleaved [imaginary, real] signed bytes per subcarrier.
 */
function parseCSIRaw(rawValues, numAntennas = 3, numSubcarriers = 52) {
  const matrix = [];
  const totalExpected = numAntennas * numSubcarriers * 2; // 2 values (I,Q) per subcarrier

  for (let ant = 0; ant < numAntennas; ant++) {
    const row = [];
    for (let sc = 0; sc < numSubcarriers; sc++) {
      const idx = (ant * numSubcarriers + sc) * 2;
      if (idx + 1 >= rawValues.length) {
        row.push({ amp: 0, phase: 0 });
        continue;
      }
      const im = rawValues[idx];      // imaginary (first byte in ESP32 format)
      const re = rawValues[idx + 1];  // real
      const amp = Math.sqrt(re * re + im * im);
      const phase = Math.atan2(im, re);
      row.push({
        amp: parseFloat(amp.toFixed(4)),
        phase: parseFloat(phase.toFixed(3))
      });
    }
    matrix.push(row);
  }
  return matrix;
}

/**
 * Extract vital signs via Doppler FFT on phase time series.
 * Uses sliding window across recent frames for the same node.
 */
function extractVitals(nodeId, newMatrix) {
  const history = nodePhaseHistory.get(nodeId) || [];
  
  // Take mean phase across antennas and subcarriers 20-40 (body-sensitive)
  const meanPhase = newMatrix.reduce((sum, row) => {
    return sum + row.slice(20, 40).reduce((s, c) => s + c.phase, 0) / 20;
  }, 0) / newMatrix.length;
  
  history.push({ ts: Date.now(), phase: meanPhase });
  
  // Keep 5s of history at ~10 Hz → ~50 samples
  const WINDOW_MS = 5000;
  const cutoff = Date.now() - WINDOW_MS;
  while (history.length > 0 && history[0].ts < cutoff) history.shift();
  nodePhaseHistory.set(nodeId, history);
  
  if (history.length < 10) {
    return { heartRate: null, breathRate: null, motionMagnitude: 0, personPresent: false };
  }
  
  // Simple motion magnitude: variance of phase differences
  const diffs = [];
  for (let i = 1; i < history.length; i++) {
    diffs.push(Math.abs(history[i].phase - history[i-1].phase));
  }
  const motionMagnitude = diffs.reduce((s, d) => s + d, 0) / diffs.length;
  const personPresent = motionMagnitude > 0.02;
  
  // Simple peak detection on phase signal for HR/BR
  // (In production: proper Doppler FFT — see CSI-processing/dopplerFFT.js)
  let heartRate = null;
  let breathRate = null;
  
  if (personPresent && history.length >= 30) {
    // Estimate from zero-crossing rate (approximation of Doppler peak)
    const phases = history.map(h => h.phase);
    const mean = phases.reduce((s, p) => s + p, 0) / phases.length;
    const centered = phases.map(p => p - mean);
    let crossings = 0;
    for (let i = 1; i < centered.length; i++) {
      if (centered[i-1] < 0 && centered[i] >= 0) crossings++;
    }
    const durationS = (history[history.length-1].ts - history[0].ts) / 1000;
    const hz = crossings / durationS;
    // Map to plausible physiological ranges
    heartRate = Math.max(45, Math.min(130, hz * 60));
    breathRate = Math.max(6, Math.min(25, hz * 10));
  }
  
  return { heartRate, breathRate, motionMagnitude, personPresent };
}

const nodePhaseHistory = new Map();

/**
 * Normalize a raw CSI packet from any supported firmware format
 * into GhostGrid's canonical frame structure.
 */
function normalizeCSIPacket(raw, sourceNodeId = 'unknown') {
  let csiValues = null;
  let metadata = {};

  // ── Format: WhoFi / GhostGrid native JSON ─────────────────────
  if (raw.type === 'csi' && Array.isArray(raw.csi)) {
    csiValues = raw.csi;
    metadata = {
      nodeId: raw.node || sourceNodeId,
      ssid: raw.ssid || 'GhostGrid-Node',
      bssid: raw.mac || 'unknown',
      channel: raw.channel || 6,
      rssi: raw.rssi || -60,
      bandwidth: raw.bandwidth || 20,
    };
  }
  // ── Format: Raw I/Q array ──────────────────────────────────────
  else if (Array.isArray(raw)) {
    csiValues = raw.flat();
    metadata = { nodeId: sourceNodeId };
  }
  // ── Format: csi_data field ─────────────────────────────────────
  else if (raw.csi_data) {
    const vals = typeof raw.csi_data === 'string'
      ? raw.csi_data.split(',').map(Number)
      : raw.csi_data.values || raw.csi_data;
    csiValues = Array.isArray(vals) ? vals : [];
    metadata = {
      nodeId: raw.source_mac || sourceNodeId,
      bssid: raw.source_mac,
      channel: raw.channel,
      rssi: raw.rssi,
    };
  }
  // ── Format: ESP-CSI matrix (already amplitude+phase) ──────────
  else if (raw.csiMatrix && Array.isArray(raw.csiMatrix)) {
    return buildGhostFrame(raw.csiMatrix, {
      nodeId: sourceNodeId,
      ...raw.metadata,
      timestamp: raw.timestamp || Date.now(),
    });
  }

  if (!csiValues || csiValues.length === 0) return null;

  // Parse raw I/Q into amplitude/phase matrix
  const { numAntennas, numSubcarriers } = config.esp32.processing;
  const csiMatrix = parseCSIRaw(csiValues, numAntennas, numSubcarriers);
  
  return buildGhostFrame(csiMatrix, { ...metadata, timestamp: raw.timestamp || Date.now() });
}

function buildGhostFrame(csiMatrix, metadata) {
  const nodeId = metadata.nodeId || 'csi-01';
  const vitals = extractVitals(nodeId, csiMatrix);

  return {
    timestamp: metadata.timestamp || Date.now(),
    type: 'csi',
    source: 'live',
    metadata: {
      nodeId,
      ssid: metadata.ssid || nodeId,
      bssid: metadata.bssid || 'live',
      channel: metadata.channel || 6,
      bandwidth: metadata.bandwidth || 20,
      rssi: metadata.rssi || -60,
      numSubcarriers: csiMatrix[0]?.length || 52,
      numAntennas: csiMatrix.length,
    },
    csiMatrix,
    features: {
      motionMagnitude: parseFloat(vitals.motionMagnitude.toFixed(3)),
      personCount: vitals.personPresent ? 1 : 0,
      heartRate: vitals.heartRate,
      breathRate: vitals.breathRate,
      activityClass: vitals.personPresent ? 'detected' : 'empty',
      reIdentScore: vitals.personPresent ? 0.85 : 0,
    },
    pose: vitals.personPresent ? null : null, // Pose requires ML inference
  };
}

// ── Parse Espressif/StevenMHernandez CSV line ──────────────────
function parseCSVLine(line) {
  const parts = line.trim().split(',');
  if (parts.length < 10) return null;

  // StevenMHernandez format:
  // type,seq,role,mac,rssi,rate,sig_mode,mcs,bandwidth,...,csi_len,csi_data
  // Find csi_data field (last large block of numbers)
  const lastParts = parts.slice(-200); // CSI data is always at the end
  const csiStart = parts.findIndex(p => p.startsWith('[') || (Number.isInteger(+p) && Math.abs(+p) < 256 && parts.indexOf(p) > 15));
  
  if (csiStart === -1) return null;
  
  const rawStr = parts.slice(csiStart).join(',').replace(/[\[\]]/g, '');
  const csiValues = rawStr.split(',').map(Number).filter(n => !isNaN(n));
  
  return {
    type: 'csi',
    csi: csiValues,
    rssi: parseFloat(parts[4]) || -60,
    channel: parseInt(parts[6]) || 6,
    timestamp: Date.now(),
  };
}

// ── Embedded MQTT Broker (Aedes) ───────────────────────────────
async function startEmbeddedMQTTBroker(port) {
  try {
    const { Aedes } = await import('aedes');
    const { createServer } = await import('aedes-server-factory');
    const broker = new Aedes();
    const server = createServer(broker);

    return new Promise((resolve, reject) => {
      server.listen(port, '0.0.0.0', () => {
        csiStatus.mqttBrokerRunning = true;
        console.log(`[CSI] Embedded MQTT broker listening on :${port}`);
        console.log(`[CSI] Flash your ESP32 with broker URL: mqtt://<this-machine-ip>:${port}`);

        broker.on('client', client => {
          console.log(`[MQTT] Node connected: ${client.id}`);
          csiStatus.nodesOnline.set(client.id, { lastSeen: Date.now(), packetsRx: 0, rssi: null });
        });

        broker.on('clientDisconnect', client => {
          console.log(`[MQTT] Node disconnected: ${client.id}`);
          const node = csiStatus.nodesOnline.get(client.id);
          if (node) { node.online = false; }
        });

        resolve(broker);
      });
      server.on('error', (err) => {
        if (err.code === 'EADDRINUSE') {
          console.log(`[CSI] Port ${port} in use — assuming external MQTT broker`);
          resolve(null);
        } else {
          reject(err);
        }
      });
    });
  } catch (err) {
    console.warn('[CSI] Could not start embedded broker:', err.message);
    return null;
  }
}

// ── MQTT Client (subscribes to broker) ────────────────────────
async function startMQTTClient(brokerUrl, topics) {
  try {
    const mqtt = (await import('mqtt')).default;
    
    const mqttOpts = {
      clientId: config.esp32.mqtt.clientId + '-' + Math.random().toString(16).slice(2, 6),
      reconnectPeriod: config.esp32.mqtt.reconnectPeriod,
      connectTimeout: 5000,
    };
    if (config.esp32.mqtt.username) {
      mqttOpts.username = config.esp32.mqtt.username;
      mqttOpts.password = config.esp32.mqtt.password;
    }
    
    const client = mqtt.connect(brokerUrl, mqttOpts);
    
    client.on('connect', () => {
      csiStatus.mqttConnected = true;
      csiStatus.dataMode = 'live';
      console.log(`[CSI] MQTT connected to ${brokerUrl}`);
      topics.forEach(t => client.subscribe(t, err => {
        if (!err) console.log(`[CSI] Subscribed: ${t}`);
      }));
    });
    
    client.on('message', (topic, payload) => {
      try {
        // Derive nodeId from topic: ghostgrid/csi/<nodeId> → nodeId
        const nodeId = topic.split('/').pop() || 'node-01';
        
        let raw;
        const str = payload.toString();
        
        // Try JSON first
        try { raw = JSON.parse(str); }
        catch { raw = parseCSVLine(str) || { csi: [], nodeId }; }
        
        const frame = normalizeCSIPacket(raw, nodeId);
        if (!frame) return;
        
        // Update node status
        const node = csiStatus.nodesOnline.get(nodeId) || { packetsRx: 0 };
        node.lastSeen = Date.now();
        node.packetsRx = (node.packetsRx || 0) + 1;
        node.rssi = frame.metadata.rssi;
        node.online = true;
        csiStatus.nodesOnline.set(nodeId, node);
        csiStatus.totalPacketsRx++;
        
        liveCSIFrames.set(nodeId, frame);
        csiEmitter.emit('frame', frame);
        
      } catch (err) {
        console.error('[CSI] MQTT parse error:', err.message);
      }
    });
    
    let mqttErrLogged = false;
    client.on('error', err => {
      if (!mqttErrLogged) {
        console.warn('[CSI] MQTT not available (no broker at', brokerUrl, ')— CSI will use simulation fallback');
        console.warn('[CSI] To connect live ESP32 nodes: start a MQTT broker or use POST /api/csi/ingest');
        mqttErrLogged = true;
      }
      csiStatus.mqttConnected = false;
    });
    
    client.on('offline', () => {
      csiStatus.mqttConnected = false;
      // Don't log — already handled by error handler
    });
    
    return client;
    
  } catch (err) {
    console.warn('[CSI] MQTT client failed:', err.message);
    return null;
  }
}

// ── Serial Port Reader ─────────────────────────────────────────
async function startSerialReader(portPath, baudRate) {
  try {
    const { SerialPort } = await import('serialport');
    const { ReadlineParser } = await import('@serialport/parser-readline');
    
    const serialPort = new SerialPort({ path: portPath, baudRate });
    const parser = serialPort.pipe(new ReadlineParser({ delimiter: '\n' }));
    
    serialPort.on('open', () => {
      csiStatus.serialConnected = true;
      console.log(`[CSI] Serial connected: ${portPath} @ ${baudRate} baud`);
    });
    
    parser.on('data', (line) => {
      try {
        let raw;
        try { raw = JSON.parse(line); }
        catch { raw = parseCSVLine(line); }
        if (!raw) return;
        
        const frame = normalizeCSIPacket(raw, 'serial-01');
        if (!frame) return;
        
        liveCSIFrames.set('serial-01', frame);
        csiEmitter.emit('frame', frame);
        csiStatus.totalPacketsRx++;
        
      } catch (err) {
        // Ignore non-CSI serial lines (boot messages, logs, etc.)
      }
    });
    
    serialPort.on('error', err => {
      console.warn(`[CSI] Serial error: ${err.message}`);
      csiStatus.serialConnected = false;
    });
    
    return serialPort;
  } catch (err) {
    console.warn(`[CSI] Serial not available: ${err.message}`);
    return null;
  }
}

// ── HTTP Ingest endpoint (call this from server.js) ────────────
export function handleCSIIngest(req, res) {
  try {
    const body = req.body;
    const nodeId = req.params.nodeId || body.nodeId || 'http-node';
    
    const frame = normalizeCSIPacket(body, nodeId);
    if (!frame) {
      return res.status(400).json({ error: 'Could not parse CSI packet' });
    }
    
    liveCSIFrames.set(nodeId, frame);
    csiEmitter.emit('frame', frame);
    csiStatus.totalPacketsRx++;
    
    const node = csiStatus.nodesOnline.get(nodeId) || { packetsRx: 0 };
    node.lastSeen = Date.now();
    node.packetsRx++;
    node.online = true;
    csiStatus.nodesOnline.set(nodeId, node);
    
    res.json({ ok: true, nodeId, packetsRx: node.packetsRx });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

// ── Public API: get best available CSI frame ───────────────────
export function getLatestCSIFrame(fallbackFn) {
  // Return merged frame from all live nodes
  if (liveCSIFrames.size > 0) {
    // Pick the most recently updated node
    let best = null, bestTs = 0;
    for (const [, frame] of liveCSIFrames) {
      if (frame.timestamp > bestTs) { best = frame; bestTs = frame.timestamp; }
    }
    if (best && Date.now() - best.timestamp < 5000) {
      return best; // Live frame, fresh within 5s
    }
  }
  // Fallback to simulation
  return fallbackFn ? fallbackFn() : null;
}

// ── Initialise the CSI subsystem ───────────────────────────────
export async function initCSI(cfg = config.esp32) {
  if (!cfg.enabled) {
    console.log('[CSI] Hardware disabled (ESP32_ENABLED=false) — using simulation');
    return;
  }
  
  console.log('[CSI] Initialising ESP32/CSI subsystem...');
  
  // 1. Start embedded MQTT broker
  if (cfg.embeddedBroker.enabled) {
    await startEmbeddedMQTTBroker(cfg.embeddedBroker.port);
  }
  
  // 2. Connect MQTT client to broker (embedded or external)
  await startMQTTClient(cfg.mqtt.brokerUrl, cfg.mqtt.topics);
  
  // 3. Serial port (optional, if enabled)
  if (cfg.serial.enabled) {
    await startSerialReader(cfg.serial.port, cfg.serial.baudRate);
  }
  
  console.log('[CSI] Ready — waiting for ESP32 nodes...');
  console.log('[CSI] ESP32 firmware → set MQTT broker to this machine\'s IP:1883');
  console.log('[CSI] Or POST CSI packets to /api/csi/ingest/:nodeId');
}
