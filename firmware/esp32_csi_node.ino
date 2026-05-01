/**
 * GhostGrid ESP32 CSI Firmware — Arduino IDE / PlatformIO Sketch
 *
 * Flash this to your ESP32-S3 to start sending live WiFi CSI packets
 * to GhostGrid via MQTT.
 *
 * Hardware:
 *   - ESP32-S3 8MB (recommended) or ESP32, ESP32-C3, ESP32-C6
 *   - USB-C cable for flashing
 *   - 2.4GHz WiFi network (or 5GHz for ESP32-S3)
 *
 * How to flash:
 *   1. Install Arduino IDE 2.x
 *   2. Add ESP32 board: https://raw.githubusercontent.com/espressif/arduino-esp32/gh-pages/package_esp32_index.json
 *   3. Install libraries: "PubSubClient" by Nick O'Leary, "ArduinoJson" by Benoit Blanchon
 *   4. Select board: ESP32S3 Dev Module (or your variant)
 *   5. Set WIFI_SSID, WIFI_PASS, MQTT_BROKER below
 *   6. Upload and open Serial Monitor @ 115200
 *
 * What it does:
 *   - Connects to WiFi and MQTT broker
 *   - Collects CSI from received 802.11 packets
 *   - Publishes JSON packets to: ghostgrid/csi/<NODE_ID>
 *   - GhostGrid's embedded broker receives on port 1883
 *   - Set MQTT_BROKER to your machine's LAN IP (e.g. 192.168.1.100)
 */

// ── CONFIGURATION — EDIT THESE ────────────────────────────────
const char* WIFI_SSID     = "YOUR_WIFI_SSID";
const char* WIFI_PASS     = "YOUR_WIFI_PASSWORD";
const char* MQTT_BROKER   = "192.168.1.100";  // GhostGrid machine's LAN IP
const int   MQTT_PORT     = 1883;
const char* NODE_ID       = "csi-01";         // Unique per ESP32 node
// ─────────────────────────────────────────────────────────────

#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include "esp_wifi.h"
#include "esp_wifi_types.h"

// MQTT topic: ghostgrid/csi/<NODE_ID>
char mqttTopic[64];

WiFiClient espClient;
PubSubClient mqtt(espClient);

// CSI buffer
#define CSI_BUFFER_LEN 512
int8_t csiBuffer[CSI_BUFFER_LEN];
uint16_t csiLen = 0;
int8_t csiRSSI = -127;
bool csiReady = false;

// ── CSI Callback ───────────────────────────────────────────────
void wifi_csi_cb(void* ctx, wifi_csi_info_t* info) {
  if (!info || !info->buf) return;
  // Copy CSI data to buffer (interleaved imaginary, real bytes)
  csiLen = min((uint16_t)info->len * 2, (uint16_t)CSI_BUFFER_LEN);
  memcpy(csiBuffer, info->buf, csiLen);
  csiRSSI = info->rx_ctrl.rssi;
  csiReady = true;
}

// ── WiFi + MQTT setup ──────────────────────────────────────────
void setup() {
  Serial.begin(115200);
  delay(1000);
  Serial.println("[GhostGrid] ESP32 CSI Node starting...");

  // Connect WiFi
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  Serial.print("[WiFi] Connecting");
  while (WiFi.status() != WL_CONNECTED) {
    delay(500); Serial.print(".");
  }
  Serial.printf("\n[WiFi] Connected: %s (IP: %s)\n", WIFI_SSID, WiFi.localIP().toString().c_str());

  // Enable CSI collection
  esp_wifi_set_promiscuous(true);
  esp_wifi_set_csi(true);
  
  wifi_csi_config_t csiCfg = {
    .lltf_en = true,
    .htltf_en = true,
    .stbc_htltf2_en = true,
    .ltf_merge_en = true,
    .channel_filter_en = true,
    .manu_scale = false,
    .shift = 15
  };
  esp_wifi_set_csi_config(&csiCfg);
  esp_wifi_set_csi_rx_cb(wifi_csi_cb, NULL);
  Serial.println("[CSI] Collection enabled");

  // Connect MQTT
  snprintf(mqttTopic, sizeof(mqttTopic), "ghostgrid/csi/%s", NODE_ID);
  mqtt.setServer(MQTT_BROKER, MQTT_PORT);
  mqtt.setBufferSize(2048);
  connectMQTT();

  Serial.printf("[GhostGrid] Publishing to %s:%d%s\n", MQTT_BROKER, MQTT_PORT, mqttTopic);
}

void connectMQTT() {
  while (!mqtt.connected()) {
    Serial.print("[MQTT] Connecting...");
    String clientId = String("ghostgrid-") + NODE_ID;
    if (mqtt.connect(clientId.c_str())) {
      Serial.println(" connected!");
    } else {
      Serial.printf(" failed (rc=%d), retrying in 5s\n", mqtt.state());
      delay(5000);
    }
  }
}

// ── Main loop ──────────────────────────────────────────────────
unsigned long lastPublish = 0;
const unsigned long PUBLISH_INTERVAL_MS = 100; // 10 Hz

void loop() {
  if (!mqtt.connected()) connectMQTT();
  mqtt.loop();

  if (csiReady && millis() - lastPublish >= PUBLISH_INTERVAL_MS) {
    csiReady = false;
    lastPublish = millis();

    // Build GhostGrid JSON packet
    StaticJsonDocument<2048> doc;
    doc["type"] = "csi";
    doc["node"] = NODE_ID;
    doc["timestamp"] = millis();
    doc["rssi"] = csiRSSI;
    doc["channel"] = WiFi.channel();
    doc["bandwidth"] = 20;

    // Encode CSI as JSON array (max 128 values to stay within buffer)
    JsonArray arr = doc.createNestedArray("csi");
    uint16_t maxVals = min(csiLen, (uint16_t)128);
    for (uint16_t i = 0; i < maxVals; i++) {
      arr.add(csiBuffer[i]);
    }

    char jsonBuf[2048];
    size_t len = serializeJson(doc, jsonBuf, sizeof(jsonBuf));
    
    if (mqtt.publish(mqttTopic, (uint8_t*)jsonBuf, len, false)) {
      Serial.printf("[CSI] Published %u bytes (rssi=%d)\n", len, csiRSSI);
    } else {
      Serial.println("[CSI] Publish failed — packet too large or disconnected");
    }
  }
}

/*
 * ALTERNATIVE: HTTP POST (no MQTT needed)
 * Replace mqtt.publish(...) with this block if you prefer HTTP:
 *
 * HTTPClient http;
 * http.begin("http://192.168.1.100:3001/api/csi/ingest/" + String(NODE_ID));
 * http.addHeader("Content-Type", "application/json");
 * int code = http.POST(jsonBuf);
 * Serial.printf("[CSI] HTTP POST → %d\n", code);
 * http.end();
 *
 * Don't forget: #include <HTTPClient.h>
 */
