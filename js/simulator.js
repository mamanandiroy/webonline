/**
 * High-Fidelity ESP32 Firmware Simulator
 * Emulates the exact logic, timings, sensors, and state-machine of esp32.ino
 */

class ESP32Simulator {
  constructor(onTelemetryCallback) {
    this.onTelemetry = onTelemetryCallback;
    this.running = false;
    this.timer = null;

    // System States (matches esp32.ino)
    this.modeAktif = true;
    this.sistemArmed = false;

    // Sensor Readings
    this.suhu = 28.5;
    this.hum = 55.0;
    this.mq2Analog = 420; // 0 - 4095
    this.ldrAnalog = 2400; // 0 - 4095
    this.jarakCm = 150; // cm
    this.flameDetected = false;
    this.pirMotion = false;
    this.irBarrierBlocked = false;

    // Derived states
    this.gas = false;
    this.api = false;
    this.gerak = false;
    this.gelap = false;
    this.intrusi = false;
    this.objekDekat = false;

    // Output States
    this.relayState = [false, false, false, false]; // [Lampu1, Lampu2, Kipas1, Kipas2]
    this.relayManual = [false, false, false, false];
    this.relayManualState = [false, false, false, false];

    // Student Counters
    this.jumlahMasuk = 12;
    this.jumlahKeluar = 7;

    // Timers & Triggers
    this.tGerakTerakhir = 0;
    this.pernahGerak = false;
    this.PIR_HOLD_MS = 5000;
    this.MQ2_AMBANG = 1800;
    this.LDR_GELAP = 1500;
    this.JARAK_DETEKSI = 60;
    this.JARAK_LEPAS = 75;

    this.pesan = "Sistem siap";
  }

  start() {
    this.running = true;
    this.updateLogic();
    this.timer = setInterval(() => {
      this.step();
    }, 1500); // MQTT_PUBLISH_INTERVAL is 1500ms in esp32.ino
  }

  stop() {
    this.running = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  step() {
    this.updateLogic();
    if (this.onTelemetry) {
      this.onTelemetry(this.getTelemetryPayload());
    }
  }

  // Exact reproduction of esp32.ino relayManaged logic
  relayManaged(channel, autoState, forceState = false, forcedValue = false) {
    let state = false;
    if (forceState) {
      state = forcedValue;
    } else if (this.relayManual[channel]) {
      state = this.relayManualState[channel];
    } else {
      state = autoState;
    }
    this.relayState[channel] = state;
  }

  resetRelayManual() {
    for (let i = 0; i < 4; i++) {
      this.relayManual[i] = false;
      this.relayManualState[i] = false;
    }
  }

  siswaDiLab() {
    const total = this.jumlahMasuk - this.jumlahKeluar;
    return Math.max(0, total);
  }

  updateLogic() {
    const now = Date.now();

    // Sensor evaluation
    this.gas = this.mq2Analog > this.MQ2_AMBANG;
    this.api = this.flameDetected;
    this.gerak = this.pirMotion;
    this.gelap = this.ldrAnalog < this.LDR_GELAP;

    // Ultrasonic logic
    if (!this.objekDekat && this.jarakCm <= this.JARAK_DETEKSI) {
      this.objekDekat = true;
    } else if (this.objekDekat && this.jarakCm >= this.JARAK_LEPAS) {
      this.objekDekat = false;
    }

    if (this.modeAktif) {
      // MODE AKTIF (OTOMATIS RUANGAN)
      this.pesan = "Ruangan normal";
      this.intrusi = false;

      // PIR Lampu 1 with 5s hold timer
      if (this.gerak) {
        this.tGerakTerakhir = now;
        this.pernahGerak = true;
      }

      const lampu1Auto = this.pernahGerak && (now - this.tGerakTerakhir < this.PIR_HOLD_MS);
      if (this.pernahGerak && (now - this.tGerakTerakhir >= this.PIR_HOLD_MS)) {
        this.pernahGerak = false;
      }

      // LDR Lampu 2
      const lampu2Auto = this.gelap;

      // DHT Kipas
      const merah = (this.suhu >= 31) || (this.hum > 60);
      const kuning = !merah && (this.suhu >= 26);

      const kipasAuto = merah;

      if (merah) {
        this.pesan = "Suhu tinggi!";
      } else if (kuning) {
        this.pesan = "Suhu hangat";
      } else if (this.hum < 40) {
        this.pesan = "Udara kering";
      }

      if (this.gas) {
        this.pesan = "BAHAYA: GAS/ASAP!";
      }
      if (this.api) {
        this.pesan = "BAHAYA: ADA API!";
      }

      // Relays in Mode Aktif
      this.relayManaged(0, lampu1Auto);
      this.relayManaged(1, lampu2Auto);
      this.relayManaged(2, kipasAuto);
      this.relayManaged(3, kipasAuto);

    } else {
      // MODE NONAKTIF / KEAMANAN (ARMED)
      this.intrusi = this.gerak || this.irBarrierBlocked || this.objekDekat;

      if (this.intrusi) {
        this.pesan = "ALARM: PENYUSUP!";
      } else {
        this.pesan = "Gedung aman";
      }

      if (this.gas) {
        this.pesan = "BAHAYA: GAS/ASAP!";
      }
      if (this.api) {
        this.pesan = "BAHAYA: ADA API!";
      }

      // Lampu forced ON on intrusion
      this.relayManaged(0, false, this.intrusi, true);
      this.relayManaged(1, false, this.intrusi, true);

      // Kipas forced OFF in security mode
      this.relayManaged(2, false, true, false);
      this.relayManaged(3, false, true, false);
    }
  }

  // Handle inbound commands from dashboard
  handleCommand(cmd) {
    if (!cmd || typeof cmd !== 'object') return false;

    if (cmd.cmd === 'RELAY') {
      const ch = cmd.ch;
      if (ch < 1 || ch > 4) return false;
      if (!this.modeAktif) {
        // ESP32 rejects manual relay when armed
        console.warn("Simulator: Relay manual ditolak: mode keamanan aktif");
        return false;
      }
      this.relayManual[ch - 1] = true;
      this.relayManualState[ch - 1] = Boolean(cmd.state);
      this.updateLogic();
      this.step();
      return true;
    }

    if (cmd.cmd === 'MODE') {
      this.modeAktif = Boolean(cmd.auto);
      this.sistemArmed = !this.modeAktif;
      this.resetRelayManual();
      this.updateLogic();
      this.step();
      return true;
    }

    if (cmd.cmd === 'ARM') {
      this.sistemArmed = Boolean(cmd.armed);
      this.modeAktif = !this.sistemArmed;
      this.resetRelayManual();
      this.updateLogic();
      this.step();
      return true;
    }

    return false;
  }

  // Simulation Trigger Helpers
  simulateStudentEnter() {
    this.jumlahMasuk++;
    this.step();
  }

  simulateStudentExit() {
    if (this.siswaDiLab() > 0) {
      this.jumlahKeluar++;
      this.step();
    }
  }

  triggerPIR(durationMs = 4000) {
    this.pirMotion = true;
    this.tGerakTerakhir = Date.now();
    this.pernahGerak = true;
    this.step();
    setTimeout(() => {
      this.pirMotion = false;
      this.step();
    }, durationMs);
  }

  triggerGas(active = true) {
    this.mq2Analog = active ? 2450 : 420;
    this.step();
  }

  triggerFlame(active = true) {
    this.flameDetected = active;
    this.step();
  }

  toggleDark(isDark) {
    this.ldrAnalog = isDark ? 850 : 2600;
    this.step();
  }

  setTemperature(temp) {
    this.suhu = parseFloat(temp);
    this.step();
  }

  setHumidity(humidity) {
    this.hum = parseFloat(humidity);
    this.step();
  }

  setDistance(cm) {
    this.jarakCm = parseInt(cm);
    this.step();
  }

  getTelemetryPayload() {
    const isAlarm = this.gas || this.api || (!this.modeAktif && this.intrusi);

    return {
      device: "RPL-SMART-LAB-01",
      temp: parseFloat(this.suhu.toFixed(1)),
      hum: parseFloat(this.hum.toFixed(1)),
      gas: this.gas,
      flame: this.api,
      pir: this.gerak,
      intruder: this.intrusi,
      ldr: this.ldrAnalog,
      mq2: this.mq2Analog,
      distance: this.jarakCm === 999 ? -1 : this.jarakCm,
      auto_mode: this.modeAktif,
      armed: this.sistemArmed,
      alarm: isAlarm,
      relays: [...this.relayState],
      manual: [...this.relayManual],
      students_inside: this.siswaDiLab(),
      students_in: this.jumlahMasuk,
      students_out: this.jumlahKeluar,
      message: this.pesan,
      wifi_connected: true,
      mqtt_connected: true
    };
  }
}

window.ESP32Simulator = ESP32Simulator;
