/**
 * GhostGrid Live Hardware Configuration
 * Edit these values to match your hardware setup.
 * 
 * All settings can also be overridden via environment variables.
 * Copy this file to config.local.js and set LOCAL=true in your env to override.
 */

export const config = {

  // ── Server ─────────────────────────────────────────────────────
  port: parseInt(process.env.PORT || '3001'),

  // ── Data Source Mode ───────────────────────────────────────────
  // 'sim'       → Pure physics simulation (no hardware needed)
  // 'live'      → All live hardware sources active
  // 'hybrid'    → Live where available, sim fallback (RECOMMENDED)
  dataMode: process.env.DATA_MODE || 'hybrid',

  // ── ESP32 / WiFi CSI ───────────────────────────────────────────
  esp32: {
    enabled: process.env.ESP32_ENABLED !== 'false',

    // MQTT transport (primary - for multiple nodes over network)
    mqtt: {
      // Your MQTT broker. Use 'mqtt://localhost:1883' for a local Mosquitto broker,
      // or 'mqtt://192.168.1.xxx:1883' for your LAN broker.
      // If you don't have a broker, GhostGrid can launch an embedded one (see embeddedBroker).
      brokerUrl: process.env.MQTT_BROKER_URL || 'mqtt://localhost:1883',

      // Topic pattern ESP32 nodes publish CSI packets to.
      // The WhoFi csi-firmware uses: ghostgrid/csi/<node-id>
      // The Espressif esp-csi example uses: esp32/csi
      topics: [
        'ghostgrid/csi/#',       // WhoFi firmware convention
        'esp32/csi',             // Espressif esp-csi example
        'csi/data',              // Generic fallback
      ],
      username: process.env.MQTT_USER || '',
      password: process.env.MQTT_PASS || '',
      clientId: 'ghostgrid-server',
      reconnectPeriod: 3000,
    },

    // Embedded MQTT broker (Aedes) - auto-starts if no external broker found
    // ESP32 nodes can connect directly to GhostGrid without a separate Mosquitto install.
    embeddedBroker: {
      enabled: process.env.EMBEDDED_MQTT !== 'false',  // true by default
      port: parseInt(process.env.MQTT_PORT || '1883'),
    },

    // Serial port transport (alternative to MQTT - for direct USB-connected ESP32)
    serial: {
      enabled: process.env.SERIAL_ENABLED === 'true',  // false by default
      // Set to your ESP32's USB serial port, e.g. '/dev/ttyUSB0' on Linux/Mac or 'COM3' on Windows
      port: process.env.SERIAL_PORT || '/dev/tty.usbserial-0001',
      baudRate: parseInt(process.env.SERIAL_BAUD || '921600'),
    },

    // Expected CSI format from firmware.
    // 'whofi'       → WhoFi csi-firmware JSON format
    // 'espressif'   → Espressif esp-csi tool CSV/binary format
    // 'steven'      → StevenMHernandez esp32-csi-tool CSV format
    // 'auto'        → Auto-detect based on packet structure
    format: process.env.CSI_FORMAT || 'auto',

    // CSI processing config
    processing: {
      numSubcarriers: 52,   // HT20=52, HT40=114
      numAntennas: 3,
      hampelK: 5,           // Hampel filter window (outlier removal)
      hampelThreshold: 3,   // Hampel sigma threshold
      dopplerWindowMs: 500, // Doppler FFT window duration
    },
  },

  // ── NV Magnetometer Sensor ─────────────────────────────────────
  nv: {
    enabled: process.env.NV_ENABLED !== 'false',

    // Transport options (choose ONE):
    // 'picoscenes'  → PicoScenes NI-USRP or custom driver output
    // 'nexmon'      → Nexmon CSI tool over UDP
    // 'serial'      → Raw ADC over serial (DIY NV sensor)
    // 'udp'         → Raw UDP frame stream (custom driver)
    // 'tcp'         → Raw TCP frame stream (PicoScenes streaming mode)
    // 'sim'         → Physics simulation (fallback)
    transport: process.env.NV_TRANSPORT || 'sim',

    // PicoScenes streaming endpoint (when transport='picoscenes' or 'tcp')
    picoscenes: {
      host: process.env.PICOSCENES_HOST || '127.0.0.1',
      port: parseInt(process.env.PICOSCENES_PORT || '4444'),
      // PicoScenes frame format: binary protobuf over TCP
      // Run: picoscenes-terminal --device 0 --mode passive --tcp-out 4444
    },

    // Nexmon CSI UDP receiver (when transport='nexmon')
    nexmon: {
      bindHost: process.env.NEXMON_BIND || '0.0.0.0',
      port: parseInt(process.env.NEXMON_UDP_PORT || '5500'),
      // On Pi: sudo nexutil -I wlan0 -s500 -b -l34 -v...
      // The Nexmon CSI extractor sends raw 4-byte floats per subcarrier per antenna.
    },

    // NV sensor physics constants (used for simulation & real-data scaling)
    physics: {
      sensitivityPt: 0.9,    // pT/√Hz (Wolf 2015 NV ensemble record)
      odmrFreqMHz: 2870,     // Zero-field splitting
      axis: '[111]',
      zeemanCoeff: 28.0,     // GHz/T gyromagnetic ratio for NV
    },
  },

  // ── Copernicus SAR ─────────────────────────────────────────────
  copernicus: {
    enabled: process.env.COPERNICUS_ENABLED !== 'false',

    // Copernicus Data Space Ecosystem credentials
    // Register free at: https://dataspace.copernicus.eu/
    // Then create an OAuth2 client at: https://identity.dataspace.copernicus.eu/
    clientId: process.env.COPERNICUS_CLIENT_ID || '',
    clientSecret: process.env.COPERNICUS_CLIENT_SECRET || '',

    // OData catalogue API (no auth needed for search)
    catalogueUrl: 'https://catalogue.dataspace.copernicus.eu/odata/v1',

    // STAC API (alternative, no auth needed)
    stacUrl: 'https://catalogue.dataspace.copernicus.eu/stac/v1',

    // S3/object storage download endpoint (requires auth token)
    s3Url: 'https://eodata.dataspace.copernicus.eu',

    // Targets to continuously monitor for new SAR passes
    monitorTargets: [
      { id: 'golden-gate', name: 'Golden Gate Bridge', lat: 37.8199, lon: -122.4783, radiusKm: 5 },
      { id: 'bay-bridge',  name: 'Bay Bridge',          lat: 37.7983, lon: -122.3778, radiusKm: 5 },
      { id: 'nepal',       name: 'Nepal Sector',         lat: 28.3949, lon:  84.1240,  radiusKm: 20 },
      { id: 'long-beach',  name: 'Port of Long Beach',   lat: 33.7701, lon: -118.1937, radiusKm: 10 },
    ],

    // How often to poll the Copernicus catalogue for new products (milliseconds)
    // Default: every 10 minutes. Copernicus ingests S1 data with ~3h latency.
    pollIntervalMs: parseInt(process.env.COPERNICUS_POLL_MS || String(10 * 60 * 1000)),

    // Sentinel-1 mission filter
    mission: 'SENTINEL-1',
    productType: 'IW_SLC__1S',  // Interferometric Wide Swath - Single Look Complex (best for InSAR)
  },

  // ── RF Geolocation (HawkEye 360-style) ────────────────────────
  rf: {
    enabled: process.env.RF_ENABLED !== 'false',

    // When real SDR hardware (RTL-SDR, HackRF, USRP) is connected,
    // point this to the SoapySDR or GNU Radio ZMQ output.
    // Format: ZMQ PUB socket publishing JSON RF observations
    sdrZmqUrl: process.env.SDR_ZMQ_URL || '',

    // Alternatively, subscribe to an RTL-433 MQTT stream
    rtl433MqttTopic: process.env.RTL433_TOPIC || 'rtl_433/+/events',

    // Frequency bands to monitor
    bands: [
      { name: 'ISM-433',  freqMHz: 433.92, bwMHz: 0.5 },
      { name: 'ISM-915',  freqMHz: 915.0,  bwMHz: 1.0 },
      { name: 'WiFi-2.4', freqMHz: 2437.0, bwMHz: 20  },
    ],
  },
};
