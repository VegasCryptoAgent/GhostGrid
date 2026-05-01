/**
 * GhostGrid App Store
 * Central reactive state using @preact/signals-core
 */
import { signal, computed, effect } from '@preact/signals-core';

// ── Connection state ───────────────────────────────────────────
export const wsConnected = signal(false);
export const wsLatency = signal(0);
export const clientId = signal('');
export const serverTime = signal(0);

// ── Simulation state ───────────────────────────────────────────
export const simRunning = signal(true);
export const simSpeed = signal(1.0);
export const simMode = signal<'nvsim' | 'csi' | 'sar' | 'fusion'>('fusion');
export const simTick = signal(0);
export const fps = signal(0);

// ── NV Sensor data ─────────────────────────────────────────────
export const lastBPt = signal<[number, number, number]>([0, 0, 0]);
export const lastBMag = signal(0);
export const lastSNR = signal(0);
export const lastSigma = signal<[number, number, number]>([0.9, 0.9, 0.9]);
export const odmrContrast = signal(0.04);
export const vitals = signal({ heartRate: 72, breathRate: 15, pAlive: 0.85, confidence: 0.7 });
export const lastFrame = signal<any>(null);
export const witnessHash = signal('');

// ── CSI data ───────────────────────────────────────────────────
export const csiFrame = signal<any>(null);
export const personCount = signal(0);
export const reIdentScore = signal(0);
export const personPose = signal<any[]>([]);

// ── SAR data ───────────────────────────────────────────────────
export const sarFrame = signal<any>(null);
export const rfEmitters = signal<any[]>([]);
export const sarTargets = signal<any[]>([]);

// ── UI State ───────────────────────────────────────────────────
export const activePanel = signal<'nvsim' | 'csi' | 'sar' | 'fusion' | 'ghost_murmur' | 'help'>('fusion');
export const sidebarOpen = signal(true);
export const theme = signal<'dark' | 'light'>('dark');
export const showGhostMurmur = signal(false);
export const showHelp = signal(false);
export const showSettings = signal(false);

// Scene drag positions
export const scenePositions = signal<{ id: string; x: number; y: number }[]>([]);

// ── Live Hardware Status ───────────────────────────────────────
export interface HardwareStatus {
  csiLive: boolean;
  nvLive: boolean;
  sarLive: boolean;
  nodesOnline: number;
  mqttBrokerRunning: boolean;
  mqttPort: number;
  nvTransport: string;
  sarDataMode: string;
  dataMode: string;
}
export const hardwareStatus = signal<HardwareStatus>({
  csiLive: false, nvLive: false, sarLive: false,
  nodesOnline: 0, mqttBrokerRunning: false, mqttPort: 1883,
  nvTransport: 'sim', sarDataMode: 'sim', dataMode: 'hybrid',
});
export const csiNodesOnline = signal<number>(0);
export const nvDataSource = signal<string>('sim'); // 'sim' | 'live' | 'picoscenes' | 'nexmon' | 'seeed'
export const sarDataSource = signal<string>('sim'); // 'sim' | 'live' | 'hybrid'

// ── Log ───────────────────────────────────────────────────────
export interface LogEntry {
  id: string;
  level: 'info' | 'warn' | 'err' | 'dbg';
  msg: string;
  ts: number;
}
export const logEntries = signal<LogEntry[]>([]);

let logIdCounter = 0;
export function pushLog(level: LogEntry['level'], msg: string) {
  const entry: LogEntry = { id: `log-${++logIdCounter}`, level, msg, ts: Date.now() };
  logEntries.value = [...logEntries.value.slice(-499), entry];
}

// ── Vitals history ─────────────────────────────────────────────
export interface VitalsPoint {
  ts: number;
  heartRate: number;
  breathRate: number;
  pAlive: number;
  bMag: number;
}
export const vitalsHistory = signal<VitalsPoint[]>([]);

// ── Computed ───────────────────────────────────────────────────
export const snrOk = computed(() => lastSNR.value > 1.5);
export const personPresent = computed(() => personCount.value > 0);
export const fusionConfidence = computed(() => {
  const nvConf = vitals.value.confidence;
  const csiConf = reIdentScore.value;
  return parseFloat(((nvConf + csiConf) / 2).toFixed(2));
});

// ── Sensor config ──────────────────────────────────────────────
export const sensorConfig = signal<any>(null);

// ── WebSocket client ───────────────────────────────────────────
let ws: WebSocket | null = null;
let pingInterval: ReturnType<typeof setInterval> | null = null;
let pingTs = 0;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

export function getWsClient() { return ws; }

export function connectWS(url: string) {
  if (ws?.readyState === WebSocket.OPEN) return;
  
  pushLog('info', `Connecting to ${url}...`);
  ws = new WebSocket(url);
  
  ws.onopen = () => {
    wsConnected.value = true;
    pushLog('info', 'WebSocket connected ✓');
    
    pingInterval = setInterval(() => {
      if (ws?.readyState === WebSocket.OPEN) {
        pingTs = Date.now();
        ws.send(JSON.stringify({ type: 'ping' }));
      }
    }, 5000);
  };
  
  ws.onmessage = (evt) => {
    try {
      const msg = JSON.parse(evt.data);
      handleWSMessage(msg);
    } catch (e) {
      console.error('WS parse error:', e);
    }
  };
  
  ws.onclose = () => {
    wsConnected.value = false;
    if (pingInterval) { clearInterval(pingInterval); pingInterval = null; }
    pushLog('warn', 'WebSocket disconnected. Reconnecting in 3s...');
    reconnectTimer = setTimeout(() => connectWS(url), 3000);
  };
  
  ws.onerror = (e) => {
    pushLog('err', 'WebSocket error');
  };
}

function handleWSMessage(msg: any) {
  switch (msg.type) {
    case 'init':
      clientId.value = msg.clientId;
      serverTime.value = msg.serverTime;
      if (msg.sarTargets) sarTargets.value = msg.sarTargets;
      if (msg.sensors) sensorConfig.value = msg.sensors;
      // Hardware status from init payload
      if (msg.hardware) {
        hardwareStatus.value = {
          csiLive: msg.hardware.csiLive || false,
          nvLive: msg.hardware.nvLive || false,
          sarLive: msg.hardware.sarLive || false,
          nodesOnline: msg.hardware.nodesOnline || 0,
          mqttBrokerRunning: msg.hardware.mqttBrokerRunning || false,
          mqttPort: msg.hardware.mqttPort || 1883,
          nvTransport: msg.sensors?.hardware?.nv?.transport || 'sim',
          sarDataMode: msg.sensors?.sarMission?.status || 'simulated',
          dataMode: msg.dataMode || 'hybrid',
        };
        nvDataSource.value = msg.hardware.nvLive ? 'live' : 'sim';
        sarDataSource.value = msg.hardware.sarLive ? 'live' : 'sim';
        csiNodesOnline.value = msg.hardware.nodesOnline || 0;
        if (msg.hardware.mqttBrokerRunning) {
          pushLog('info', `MQTT broker :${msg.hardware.mqttPort} — ESP32 connect target ready`);
        }
        if (msg.hardware.sarLive) pushLog('info', 'Copernicus SAR live ✓');
        if (msg.hardware.nvLive) pushLog('info', `NV sensor live (${msg.sensors?.hardware?.nv?.transport}) ✓`);
        if (msg.hardware.csiLive) pushLog('info', `CSI live — ${msg.hardware.nodesOnline} node(s) online ✓`);
      }
      pushLog('info', `Initialized • client ${msg.clientId.slice(0, 8)}`);
      break;
      
    case 'frame':
      simTick.value = msg.tick;
      
      if (msg.nv) {
        const nv = msg.nv;
        lastBPt.value = nv.bPt as [number, number, number];
        lastBMag.value = nv.bMag;
        lastSNR.value = nv.snr;
        odmrContrast.value = nv.odmrContrast;
        lastFrame.value = nv;
        witnessHash.value = nv.witnessHash;
        fps.value = nv.fps;
        
        if (nv.vitals) {
          vitals.value = nv.vitals;
          // Append to history (every 10th frame)
          if (msg.tick % 10 === 0) {
            const point: VitalsPoint = {
              ts: nv.timestamp,
              heartRate: nv.vitals.heartRate,
              breathRate: nv.vitals.breathRate,
              pAlive: nv.vitals.pAlive,
              bMag: nv.bMag
            };
            const hist = vitalsHistory.value;
            vitalsHistory.value = hist.length > 300 ? [...hist.slice(-299), point] : [...hist, point];
          }
        }
      }
      
      if (msg.csi) {
        const csi = msg.csi;
        csiFrame.value = csi;
        personCount.value = csi.features?.personCount ?? 0;
        reIdentScore.value = csi.features?.reIdentScore ?? 0;
        if (csi.pose) personPose.value = csi.pose;
      }
      
      if (msg.sar) {
        sarFrame.value = msg.sar;
        if (msg.sar.rfEmitters) rfEmitters.value = msg.sar.rfEmitters;
        sarDataSource.value = msg.sar.source || 'sim';
      }

      // Update live hardware status from every frame
      if (msg.hardware) {
        const prev = hardwareStatus.value;
        const next: HardwareStatus = {
          ...prev,
          csiLive: msg.hardware.csiLive || false,
          nvLive: msg.hardware.nvLive || false,
          sarLive: msg.hardware.sarLive || false,
          nodesOnline: msg.hardware.nodesOnline || 0,
        };
        if (JSON.stringify(next) !== JSON.stringify(prev)) {
          hardwareStatus.value = next;
          csiNodesOnline.value = next.nodesOnline;
          nvDataSource.value = next.nvLive ? (next.nvTransport || 'live') : 'sim';
        }
      }
      break;
      
    case 'pong':
      wsLatency.value = Date.now() - pingTs;
      break;
      
    case 'sim:state':
      simRunning.value = msg.running;
      break;
  }
}

// ── Sim control ────────────────────────────────────────────────
export function sendSimControl(type: string, extra: Record<string, any> = {}) {
  if (ws?.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type, ...extra }));
  }
}

export function toggleSim() {
  if (simRunning.value) {
    sendSimControl('sim:pause');
    simRunning.value = false;
    pushLog('dbg', 'Simulation paused');
  } else {
    sendSimControl('sim:run');
    simRunning.value = true;
    pushLog('dbg', 'Simulation running');
  }
}

export function cycleSpeed() {
  const speeds = [0.25, 0.5, 1.0, 2.0, 4.0];
  const idx = speeds.indexOf(simSpeed.value);
  simSpeed.value = speeds[(idx + 1) % speeds.length];
  sendSimControl('sim:speed', { speed: simSpeed.value });
}

// Init from localStorage
try {
  const savedTheme = localStorage.getItem('gg-theme');
  if (savedTheme === 'light' || savedTheme === 'dark') theme.value = savedTheme;
  
  const savedPositions = localStorage.getItem('gg-scene-positions');
  if (savedPositions) scenePositions.value = JSON.parse(savedPositions);
} catch {}

// Persist theme + positions
effect(() => {
  localStorage.setItem('gg-theme', theme.value);
  document.documentElement.setAttribute('data-theme', theme.value);
});
effect(() => {
  try { localStorage.setItem('gg-scene-positions', JSON.stringify(scenePositions.value)); } catch {}
});
