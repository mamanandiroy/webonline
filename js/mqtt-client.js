/**
 * MQTT Client Manager for RPL Smart Laboratory
 * Connects to EMQX Broker via WebSockets and handles telemetry / control topics.
 */

class SmartLabMQTT {
  constructor(options = {}) {
    this.options = {
      host: options.host || 'broker.emqx.io',
      port: options.port || (location.protocol === 'https:' ? 8084 : 8083),
      path: options.path || '/mqtt',
      useSSL: options.useSSL !== undefined ? options.useSSL : (location.protocol === 'https:' || true),
      clientId: options.clientId || 'SmartLab-Web-' + Math.random().toString(16).substring(2, 10),
      topicTelemetry: options.topicTelemetry || 'rpl/smartlab/telemetry',
      topicControl: options.topicControl || 'rpl/smartlab/control',
      ...options
    };

    this.client = null;
    this.isConnected = false;
    this.listeners = {
      telemetry: [],
      status: [],
      log: []
    };
  }

  // Event subscription
  on(event, callback) {
    if (this.listeners[event]) {
      this.listeners[event].push(callback);
    }
  }

  emit(event, data) {
    if (this.listeners[event]) {
      this.listeners[event].forEach(cb => cb(data));
    }
  }

  log(type, msg, detail = null) {
    const logItem = {
      time: new Date().toLocaleTimeString(),
      type, // 'info', 'success', 'warning', 'error', 'tx', 'rx'
      message: msg,
      detail: detail
    };
    this.emit('log', logItem);
  }

  connect() {
    if (this.client) {
      try {
        this.client.end(true);
      } catch (e) {}
    }

    const protocol = this.options.useSSL ? 'wss' : 'ws';
    const brokerUrl = `${protocol}://${this.options.host}:${this.options.port}${this.options.path}`;

    this.log('info', `Menghubungkan ke MQTT Broker: ${brokerUrl}`);
    this.emit('status', { status: 'connecting', message: 'Menghubungkan...' });

    try {
      this.client = mqtt.connect(brokerUrl, {
        clientId: this.options.clientId,
        clean: true,
        connectTimeout: 5000,
        reconnectPeriod: 4000,
        keepalive: 30
      });

      this.client.on('connect', () => {
        this.isConnected = true;
        this.log('success', `Terhubung ke broker (${this.options.host})`);
        this.emit('status', { status: 'connected', message: 'Online' });

        // Subscribe to telemetry topic
        this.client.subscribe(this.options.topicTelemetry, { qos: 0 }, (err) => {
          if (!err) {
            this.log('info', `Subscribed ke topik: ${this.options.topicTelemetry}`);
          } else {
            this.log('error', `Gagal subscribe topik: ${err.message}`);
          }
        });
      });

      this.client.on('message', (topic, message) => {
        if (topic === this.options.topicTelemetry) {
          try {
            const data = JSON.parse(message.toString());
            this.emit('telemetry', data);
            this.log('rx', `Telemetry diterima (${data.device || 'ESP32'})`, data);
          } catch (e) {
            this.log('warning', `Payload bukan JSON valid: ${message.toString()}`);
          }
        }
      });

      this.client.on('reconnect', () => {
        this.log('warning', 'Mencoba menghubungkan ulang ke MQTT broker...');
        this.emit('status', { status: 'reconnecting', message: 'Reconnecting...' });
      });

      this.client.on('offline', () => {
        this.isConnected = false;
        this.log('warning', 'Koneksi MQTT terputus (Offline)');
        this.emit('status', { status: 'offline', message: 'Offline' });
      });

      this.client.on('error', (err) => {
        this.isConnected = false;
        this.log('error', `Error koneksi MQTT: ${err.message}`);
        this.emit('status', { status: 'error', message: 'Error' });
      });

      this.client.on('close', () => {
        this.isConnected = false;
        this.emit('status', { status: 'disconnected', message: 'Disconnected' });
      });

    } catch (err) {
      this.log('error', `Exception MQTT: ${err.message}`);
      this.emit('status', { status: 'error', message: 'Error' });
    }
  }

  disconnect() {
    if (this.client) {
      this.client.end(true, () => {
        this.isConnected = false;
        this.log('info', 'Koneksi MQTT diputus manual');
        this.emit('status', { status: 'disconnected', message: 'Terputus' });
      });
    }
  }

  // Publish generic command to rpl/smartlab/control
  publishCommand(cmdObject) {
    if (!this.client || !this.isConnected) {
      this.log('warning', 'Gagal kirim: MQTT belum terhubung', cmdObject);
      return false;
    }

    const payload = JSON.stringify(cmdObject);
    this.client.publish(this.options.topicControl, payload, { qos: 0 }, (err) => {
      if (err) {
        this.log('error', `Gagal kirim ke ${this.options.topicControl}: ${err.message}`);
      } else {
        this.log('tx', `Kirim kontrol: ${payload}`, cmdObject);
      }
    });
    return true;
  }

  // Control Relay: {"cmd":"RELAY", "ch": channel, "state": boolean}
  sendRelay(channel, state) {
    return this.publishCommand({
      cmd: 'RELAY',
      ch: channel, // 1 to 4
      state: Boolean(state)
    });
  }

  // Control Mode: {"cmd":"MODE", "auto": boolean}
  sendMode(autoMode) {
    return this.publishCommand({
      cmd: 'MODE',
      auto: Boolean(autoMode)
    });
  }

  // Control Security Armed: {"cmd":"ARM", "armed": boolean}
  sendArm(armed) {
    return this.publishCommand({
      cmd: 'ARM',
      armed: Boolean(armed)
    });
  }
}

window.SmartLabMQTT = SmartLabMQTT;
