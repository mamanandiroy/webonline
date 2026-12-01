/**
 * Main Application Logic for RPL Smart Laboratory Dashboard
 * Integrates MQTT Client, ESP32 Firmware Protocol, Real-time Charts, OLED Preview, and Audio Alarm.
 * Fully optimized for responsive layouts (Mobile, Tablet, Desktop).
 */

// Global State
const appState = {
  isSimulated: false,
  isMuted: true,
  lastTelemetry: null,
  history: {
    labels: [],
    temp: [],
    hum: [],
    mq2: [],
    ldr: []
  },
  audioCtx: null,
  alarmInterval: null
};

// Initialize MQTT and Simulator
let mqttClient = null;
let simulator = null;
let envChart = null;
let sensorChart = null;

// Initialize on DOM Ready
document.addEventListener('DOMContentLoaded', () => {
  initCharts();
  initAudio();
  initMQTT();
  initSimulator();
  initUIEventListeners();
  renderOLEDInitial();

  // Try auto-starting in Live MQTT mode first, fallback seamlessly if needed
  mqttClient.connect();
});

// Initialize Chart.js
function initCharts() {
  const chartFont = {
    family: "'Plus Jakarta Sans', sans-serif",
    size: 10
  };

  // Environmental Chart (Temp & Hum)
  const ctxEnv = document.getElementById('chartEnv')?.getContext('2d');
  if (ctxEnv) {
    envChart = new Chart(ctxEnv, {
      type: 'line',
      data: {
        labels: [],
        datasets: [
          {
            label: 'Suhu (°C)',
            data: [],
            borderColor: '#f43f5e',
            backgroundColor: 'rgba(244, 63, 94, 0.1)',
            borderWidth: 2,
            tension: 0.35,
            fill: true,
            yAxisID: 'y'
          },
          {
            label: 'Kelembapan (%)',
            data: [],
            borderColor: '#06b6d4',
            backgroundColor: 'rgba(6, 182, 212, 0.1)',
            borderWidth: 2,
            tension: 0.35,
            fill: true,
            yAxisID: 'y1'
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { labels: { color: '#94a3b8', font: chartFont, boxWidth: 12 } }
        },
        scales: {
          x: {
            grid: { color: 'rgba(51, 65, 85, 0.25)' },
            ticks: { color: '#64748b', font: chartFont, maxTicksLimit: 6 }
          },
          y: {
            type: 'linear',
            position: 'left',
            min: 15,
            max: 45,
            grid: { color: 'rgba(51, 65, 85, 0.25)' },
            ticks: { color: '#f43f5e', font: chartFont }
          },
          y1: {
            type: 'linear',
            position: 'right',
            min: 20,
            max: 100,
            grid: { drawOnChartArea: false },
            ticks: { color: '#06b6d4', font: chartFont }
          }
        }
      }
    });
  }

  // Sensor Chart (Gas & Light ADC)
  const ctxSensors = document.getElementById('chartSensors')?.getContext('2d');
  if (ctxSensors) {
    sensorChart = new Chart(ctxSensors, {
      type: 'line',
      data: {
        labels: [],
        datasets: [
          {
            label: 'MQ-2 Gas (ADC)',
            data: [],
            borderColor: '#f59e0b',
            backgroundColor: 'rgba(245, 158, 11, 0.1)',
            borderWidth: 2,
            tension: 0.35,
            fill: true
          },
          {
            label: 'LDR Cahaya (ADC)',
            data: [],
            borderColor: '#38bdf8',
            backgroundColor: 'rgba(56, 189, 248, 0.08)',
            borderWidth: 2,
            tension: 0.35,
            fill: true
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { labels: { color: '#94a3b8', font: chartFont, boxWidth: 12 } }
        },
        scales: {
          x: {
            grid: { color: 'rgba(51, 65, 85, 0.25)' },
            ticks: { color: '#64748b', font: chartFont, maxTicksLimit: 6 }
          },
          y: {
            min: 0,
            max: 4095,
            grid: { color: 'rgba(51, 65, 85, 0.25)' },
            ticks: { color: '#94a3b8', font: chartFont }
          }
        }
      }
    });
  }
}

// Push data to charts
function updateCharts(timeStr, temp, hum, mq2, ldr) {
  const maxPoints = 20;

  if (envChart) {
    envChart.data.labels.push(timeStr);
    envChart.data.datasets[0].data.push(temp !== null ? temp : null);
    envChart.data.datasets[1].data.push(hum !== null ? hum : null);

    if (envChart.data.labels.length > maxPoints) {
      envChart.data.labels.shift();
      envChart.data.datasets[0].data.shift();
      envChart.data.datasets[1].data.shift();
    }
    envChart.update('none');
  }

  if (sensorChart) {
    sensorChart.data.labels.push(timeStr);
    sensorChart.data.datasets[0].data.push(mq2);
    sensorChart.data.datasets[1].data.push(ldr);

    if (sensorChart.data.labels.length > maxPoints) {
      sensorChart.data.labels.shift();
      sensorChart.data.datasets[0].data.shift();
      sensorChart.data.datasets[1].data.shift();
    }
    sensorChart.update('none');
  }
}

// Initialize Web Audio for Buzzer
function initAudio() {
  const muteBtn = document.getElementById('btnMuteSound');
  if (muteBtn) {
    muteBtn.addEventListener('click', () => {
      appState.isMuted = !appState.isMuted;
      updateMuteButtonUI();
      if (!appState.isMuted && !appState.audioCtx) {
        try {
          appState.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        } catch (e) {
          console.warn('AudioContext not supported');
        }
      }
    });
  }
}

function updateMuteButtonUI() {
  const muteBtn = document.getElementById('btnMuteSound');
  if (!muteBtn) return;
  if (appState.isMuted) {
    muteBtn.innerHTML = '<i class="fa-solid fa-volume-xmark"></i><span class="hidden md:inline ml-1.5">Audio: Senyap</span>';
    muteBtn.className = 'px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 text-slate-400 hover:text-white transition flex items-center shrink-0';
    muteBtn.title = "Audio Senyap (Klik untuk aktifkan alarm suara)";
  } else {
    muteBtn.innerHTML = '<i class="fa-solid fa-volume-high text-emerald-400"></i><span class="hidden md:inline ml-1.5 text-emerald-400">Audio: Aktif</span>';
    muteBtn.className = 'px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/30 transition flex items-center shrink-0';
    muteBtn.title = "Audio Aktif (Klik untuk membisukan)";
  }
}

function playBuzzerBeep() {
  if (appState.isMuted) return;
  try {
    if (!appState.audioCtx) {
      appState.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (appState.audioCtx.state === 'suspended') {
      appState.audioCtx.resume();
    }

    const osc = appState.audioCtx.createOscillator();
    const gain = appState.audioCtx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(880, appState.audioCtx.currentTime); // A5
    osc.frequency.setValueAtTime(1760, appState.audioCtx.currentTime + 0.15); // A6

    gain.gain.setValueAtTime(0.12, appState.audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, appState.audioCtx.currentTime + 0.3);

    osc.connect(gain);
    gain.connect(appState.audioCtx.destination);

    osc.start();
    osc.stop(appState.audioCtx.currentTime + 0.3);
  } catch (e) {
    // Audio context policy blocked
  }
}

// MQTT Initialization
function initMQTT() {
  // Load saved settings if any
  const savedBroker = localStorage.getItem('smartlab_broker_host') || 'broker.emqx.io';
  const savedPort = localStorage.getItem('smartlab_broker_port') || (location.protocol === 'https:' ? '8084' : '8083');

  mqttClient = new SmartLabMQTT({
    host: savedBroker,
    port: parseInt(savedPort),
    useSSL: savedPort === '8084' || location.protocol === 'https:'
  });

  mqttClient.on('status', ({ status, message }) => {
    updateConnectionStatusUI(status, message);
  });

  mqttClient.on('telemetry', (data) => {
    if (!appState.isSimulated) {
      handleTelemetryUpdate(data);
    }
  });

  mqttClient.on('log', (logItem) => {
    appendLogUI(logItem);
  });
}

// Simulator Initialization
function initSimulator() {
  simulator = new ESP32Simulator((data) => {
    if (appState.isSimulated) {
      handleTelemetryUpdate(data);
    }
  });
}

// Main Telemetry Handler (Processes data exactly matching ESP32 firmware)
function handleTelemetryUpdate(data) {
  appState.lastTelemetry = data;

  const nowTime = new Date().toLocaleTimeString();

  // 1. Alarm Audio & Visual
  if (data.alarm) {
    if (!appState.alarmInterval) {
      appState.alarmInterval = setInterval(playBuzzerBeep, 800);
      playBuzzerBeep();
    }
  } else {
    if (appState.alarmInterval) {
      clearInterval(appState.alarmInterval);
      appState.alarmInterval = null;
    }
  }

  // 2. Update System Mode UI (auto_mode vs armed)
  updateModeUI(data.auto_mode, data.armed, data.message, data.alarm, data.intruder);

  // 3. Update Relays UI
  updateRelaysUI(data.relays, data.manual, data.auto_mode);

  // 4. Update Environmental Sensors (DHT11)
  updateDHTUI(data.temp, data.hum);

  // 5. Update Safety & Analog Sensors (MQ-2, Flame, PIR, LDR, Ultrasonic)
  updateSensorsUI(data);

  // 6. Update Student Counter & Smart Door
  updateStudentsUI(data.students_inside, data.students_in, data.students_out);

  // 7. Update Hardware Status (RGB LED, ESP32 Connection)
  updateHardwareStatusUI(data);

  // 8. Update Virtual OLED Screen
  updateVirtualOLED(data);

  // 9. Update Real-time Charts
  updateCharts(nowTime, data.temp, data.hum, data.mq2, data.ldr);
}

// Update Mode UI
function updateModeUI(autoMode, armed, message, isAlarm, isIntruder) {
  const modeBadge = document.getElementById('systemModeBadge');
  const modeToggle = document.getElementById('systemModeToggle');
  const systemStatusMsg = document.getElementById('systemStatusMsg');
  const alarmBanner = document.getElementById('alarmBanner');
  const alarmBannerText = document.getElementById('alarmBannerText');

  // Mode badge
  if (autoMode) {
    if (modeBadge) {
      modeBadge.innerHTML = '<span class="inline-block w-2 h-2 rounded-full bg-emerald-400 mr-1.5 animate-pulse"></span>MODE AKTIF';
      modeBadge.className = 'px-2.5 py-1 rounded-full text-[10px] sm:text-xs font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 flex items-center shrink-0';
    }
    if (modeToggle) modeToggle.checked = true;
  } else {
    if (modeBadge) {
      modeBadge.innerHTML = '<span class="inline-block w-2 h-2 rounded-full bg-amber-400 mr-1.5 animate-pulse"></span>KEAMANAN (ARMED)';
      modeBadge.className = 'px-2.5 py-1 rounded-full text-[10px] sm:text-xs font-bold bg-amber-500/10 text-amber-400 border border-amber-500/30 flex items-center shrink-0';
    }
    if (modeToggle) modeToggle.checked = false;
  }

  // System status text
  if (systemStatusMsg) {
    systemStatusMsg.innerText = message || "Normal";
    if (isAlarm) {
      systemStatusMsg.className = "text-rose-400 font-bold tracking-wide animate-pulse truncate text-[11px] sm:text-xs";
    } else {
      systemStatusMsg.className = "text-slate-300 font-medium truncate text-[11px] sm:text-xs";
    }
  }

  // Alarm Banner
  if (alarmBanner && alarmBannerText) {
    if (isAlarm) {
      alarmBanner.classList.remove('hidden');
      alarmBannerText.innerText = message || "PERINGATAN BAHAYA ATAU PENYUSUP!";
      document.body.classList.add('alarm-active');
    } else {
      alarmBanner.classList.add('hidden');
      document.body.classList.remove('alarm-active');
    }
  }
}

// Update Relays UI
function updateRelaysUI(relays, manual, autoMode) {
  for (let ch = 1; ch <= 4; ch++) {
    const idx = ch - 1;
    const isState = relays && relays[idx];
    const isManual = manual && manual[idx];

    const toggle = document.getElementById(`relayToggle_${ch}`);
    const badge = document.getElementById(`relayBadge_${ch}`);
    const card = document.getElementById(`relayCard_${ch}`);
    const icon = document.getElementById(`relayIcon_${ch}`);

    if (toggle) {
      toggle.checked = isState;
      // ESP32 blocks manual controls when in security mode (!autoMode)
      toggle.disabled = !autoMode;
      const cardContainer = toggle.closest('.relay-item-container');
      if (cardContainer) {
        if (!autoMode) {
          cardContainer.title = "Kontrol manual ditolak oleh firmware ESP32 saat Mode Keamanan Aktif";
        } else {
          cardContainer.title = "";
        }
      }
    }

    if (badge) {
      if (!autoMode) {
        badge.innerHTML = '<span class="text-amber-400 font-medium"><i class="fa-solid fa-shield-halved mr-1"></i>Keamanan</span>';
      } else if (isManual) {
        badge.innerHTML = '<span class="text-sky-400 font-medium"><i class="fa-solid fa-hand mr-1"></i>Manual</span>';
      } else {
        badge.innerHTML = '<span class="text-emerald-400 font-medium"><i class="fa-solid fa-robot mr-1"></i>Otomatis</span>';
      }
    }

    if (card) {
      if (isState) {
        card.classList.add('border-emerald-500/50', 'bg-emerald-950/20');
        card.classList.remove('border-slate-800');
      } else {
        card.classList.remove('border-emerald-500/50', 'bg-emerald-950/20');
        card.classList.add('border-slate-800');
      }
    }

    if (icon) {
      if (ch <= 2) {
        // Lampu
        if (isState) {
          icon.className = 'fa-solid fa-lightbulb text-amber-400 text-xl sm:text-2xl drop-shadow-[0_0_8px_rgba(251,191,36,0.6)]';
        } else {
          icon.className = 'fa-regular fa-lightbulb text-slate-500 text-xl sm:text-2xl';
        }
      } else {
        // Kipas
        if (isState) {
          icon.className = 'fa-solid fa-fan text-cyan-400 text-xl sm:text-2xl animate-spin-fast drop-shadow-[0_0_8px_rgba(6,182,212,0.6)]';
        } else {
          icon.className = 'fa-solid fa-fan text-slate-500 text-xl sm:text-2xl';
        }
      }
    }
  }
}

// Update Temperature & Humidity UI
function updateDHTUI(temp, hum) {
  const tempVal = document.getElementById('valTemperature');
  const humVal = document.getElementById('valHumidity');
  const tempStatus = document.getElementById('statusTemperature');
  const humStatus = document.getElementById('statusHumidity');

  if (tempVal) {
    tempVal.innerText = temp !== null && temp !== undefined ? `${temp}°C` : '--°C';
  }
  if (humVal) {
    humVal.innerText = hum !== null && hum !== undefined ? `${hum}%` : '--%';
  }

  if (tempStatus) {
    if (temp >= 31) {
      tempStatus.innerHTML = '<span class="px-2 py-0.5 rounded text-[10px] sm:text-xs font-bold bg-rose-500/20 text-rose-400 border border-rose-500/30">Tinggi (Kipas ON)</span>';
    } else if (temp >= 26) {
      tempStatus.innerHTML = '<span class="px-2 py-0.5 rounded text-[10px] sm:text-xs font-bold bg-amber-500/20 text-amber-400 border border-amber-500/30">Hangat (Waspada)</span>';
    } else if (temp !== null) {
      tempStatus.innerHTML = '<span class="px-2 py-0.5 rounded text-[10px] sm:text-xs font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">Sejuk / Normal</span>';
    } else {
      tempStatus.innerHTML = '<span class="text-[10px] text-slate-500">Sensor Off</span>';
    }
  }

  if (humStatus) {
    if (hum > 60) {
      humStatus.innerHTML = '<span class="px-2 py-0.5 rounded text-[10px] sm:text-xs font-bold bg-rose-500/20 text-rose-400 border border-rose-500/30">Lembap (&gt;60%)</span>';
    } else if (hum < 40) {
      humStatus.innerHTML = '<span class="px-2 py-0.5 rounded text-[10px] sm:text-xs font-bold bg-amber-500/20 text-amber-400 border border-amber-500/30">Kering (&lt;40%)</span>';
    } else if (hum !== null) {
      humStatus.innerHTML = '<span class="px-2 py-0.5 rounded text-[10px] sm:text-xs font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">Ideal (40-60%)</span>';
    }
  }
}

// Update Safety & Analog Sensors
function updateSensorsUI(data) {
  // MQ-2 Gas
  const mq2Val = document.getElementById('valMQ2');
  const mq2Bar = document.getElementById('barMQ2');
  const mq2Badge = document.getElementById('badgeMQ2');
  if (mq2Val) mq2Val.innerText = `${data.mq2} ADC`;
  if (mq2Bar) {
    const pct = Math.min(100, Math.round((data.mq2 / 4095) * 100));
    mq2Bar.style.width = `${pct}%`;
    mq2Bar.className = data.gas ? 'h-full bg-rose-500 rounded-full transition-all' : 'h-full bg-amber-500 rounded-full transition-all';
  }
  if (mq2Badge) {
    if (data.gas) {
      mq2Badge.innerHTML = '<span class="px-2 py-0.5 rounded-full text-[10px] sm:text-xs font-bold bg-rose-500/20 text-rose-400 border border-rose-500/30 animate-pulse"><i class="fa-solid fa-triangle-exclamation mr-1"></i>Gas/Asap!</span>';
    } else {
      mq2Badge.innerHTML = '<span class="px-2 py-0.5 rounded-full text-[10px] sm:text-xs font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"><i class="fa-solid fa-circle-check mr-1"></i>Aman</span>';
    }
  }

  // Flame Sensor
  const flameBadge = document.getElementById('badgeFlame');
  if (flameBadge) {
    if (data.flame) {
      flameBadge.innerHTML = '<span class="px-2 py-0.5 rounded-full text-[10px] sm:text-xs font-bold bg-rose-500/20 text-rose-400 border border-rose-500/30 animate-pulse"><i class="fa-solid fa-fire mr-1"></i>API!</span>';
    } else {
      flameBadge.innerHTML = '<span class="px-2 py-0.5 rounded-full text-[10px] sm:text-xs font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"><i class="fa-solid fa-shield mr-1"></i>Aman</span>';
    }
  }

  // PIR Motion
  const pirBadge = document.getElementById('badgePIR');
  if (pirBadge) {
    if (data.pir) {
      pirBadge.innerHTML = '<span class="px-2 py-0.5 rounded-full text-[10px] sm:text-xs font-bold bg-sky-500/20 text-sky-400 border border-sky-500/30 animate-pulse"><i class="fa-solid fa-person-walking mr-1"></i>Ada Gerak</span>';
    } else {
      pirBadge.innerHTML = '<span class="px-2 py-0.5 rounded-full text-[10px] sm:text-xs font-bold bg-slate-800 text-slate-400 border border-slate-700">Tidak Ada</span>';
    }
  }

  // LDR Light
  const ldrVal = document.getElementById('valLDR');
  const ldrBar = document.getElementById('barLDR');
  const ldrBadge = document.getElementById('badgeLDR');
  if (ldrVal) ldrVal.innerText = `${data.ldr} ADC`;
  if (ldrBar) {
    const pct = Math.min(100, Math.round((data.ldr / 4095) * 100));
    ldrBar.style.width = `${pct}%`;
  }
  if (ldrBadge) {
    const isDark = data.ldr < 1500;
    if (isDark) {
      ldrBadge.innerHTML = '<span class="px-2 py-0.5 rounded-full text-[10px] sm:text-xs font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30"><i class="fa-solid fa-moon mr-1"></i>Gelap</span>';
    } else {
      ldrBadge.innerHTML = '<span class="px-2 py-0.5 rounded-full text-[10px] sm:text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30"><i class="fa-solid fa-sun mr-1"></i>Terang</span>';
    }
  }

  // Ultrasonic Distance
  const distVal = document.getElementById('valDistance');
  const distBar = document.getElementById('barDistance');
  const distStatus = document.getElementById('statusDistance');
  if (distVal) {
    distVal.innerText = data.distance > 0 ? `${data.distance} cm` : 'Diluar';
  }
  if (distBar) {
    const clampDist = Math.max(0, Math.min(200, data.distance > 0 ? data.distance : 200));
    const pct = Math.round((clampDist / 200) * 100);
    distBar.style.width = `${pct}%`;
  }
  if (distStatus) {
    if (data.distance > 0 && data.distance <= 60) {
      distStatus.innerHTML = '<span class="text-rose-400 font-bold"><i class="fa-solid fa-bullseye mr-1"></i>Objek Dekat (&le;60cm)</span>';
    } else {
      distStatus.innerHTML = '<span class="text-slate-400">Jarak Bebas (&gt;60cm)</span>';
    }
  }

  // Intrusion Alert badge
  const intruderBadge = document.getElementById('badgeIntruder');
  if (intruderBadge) {
    if (data.intruder) {
      intruderBadge.classList.remove('hidden');
    } else {
      intruderBadge.classList.add('hidden');
    }
  }
}

// Update Student Counter & Door Status
function updateStudentsUI(inside, studentsIn, studentsOut) {
  const insideEl = document.getElementById('countStudentsInside');
  const inEl = document.getElementById('countStudentsIn');
  const outEl = document.getElementById('countStudentsOut');

  if (insideEl) insideEl.innerText = inside !== undefined ? inside : 0;
  if (inEl) inEl.innerText = studentsIn !== undefined ? studentsIn : 0;
  if (outEl) outEl.innerText = studentsOut !== undefined ? studentsOut : 0;
}

// Update Hardware LEDs & Status
function updateHardwareStatusUI(data) {
  // ESP32 RGB LED Logic from firmware:
  // Red: (suhu >= 31 || hum > 60 || gas || api || (intruder && !auto_mode))
  // Yellow: (!red && suhu >= 26)
  // Green: (!red && !yellow)
  const isRed = (data.temp >= 31) || (data.hum > 60) || data.gas || data.flame || (data.intruder && !data.auto_mode);
  const isYellow = !isRed && (data.temp >= 26);
  const isGreen = !isRed && !isYellow;

  const ledR = document.getElementById('ledRed');
  const ledY = document.getElementById('ledYellow');
  const ledG = document.getElementById('ledGreen');

  if (ledR) ledR.className = isRed ? 'led-lamp led-red-on' : 'led-lamp led-red-off';
  if (ledY) ledY.className = isYellow ? 'led-lamp led-yellow-on' : 'led-lamp led-yellow-off';
  if (ledG) ledG.className = isGreen ? 'led-lamp led-green-on' : 'led-lamp led-green-off';

  // Buzzer Indicator
  const buzzerIndicator = document.getElementById('buzzerIndicator');
  if (buzzerIndicator) {
    if (data.alarm) {
      buzzerIndicator.innerHTML = '<i class="fa-solid fa-bell text-rose-400 animate-bounce mr-1"></i> <span class="text-rose-400 font-bold">BUZZER ON</span>';
    } else {
      buzzerIndicator.innerHTML = '<i class="fa-regular fa-bell-slash text-slate-500 mr-1"></i> <span class="text-slate-500 font-medium">Buzzer Off</span>';
    }
  }
}

// Update Virtual OLED Screen to mirror exact SSD1306 128x64 display
function updateVirtualOLED(data) {
  const line1 = document.getElementById('oledLine1');
  const line2 = document.getElementById('oledLine2');
  const line3 = document.getElementById('oledLine3');
  const line4 = document.getElementById('oledLine4');
  const line5 = document.getElementById('oledLine5');
  const line6 = document.getElementById('oledLine6');
  const line7 = document.getElementById('oledLine7');
  const line8 = document.getElementById('oledLine8');

  if (!line1) return;

  // Baris 1: MODE:AKTIF/NONAKTIF S:5
  const modeTxt = data.auto_mode ? 'AKTIF' : 'NONAKTIF';
  line1.innerText = `MODE:${modeTxt} S:${data.students_inside}`;

  // Baris 2: Suhu:28.5C RH:65%
  const tempTxt = data.temp !== null ? `${data.temp.toFixed(1)}C` : '--C';
  const humTxt = data.hum !== null ? `${Math.round(data.hum)}%` : '--%';
  line2.innerText = `Suhu:${tempTxt} RH:${humTxt}`;

  // Baris 3: Gas:ADA/AMAN Api:ADA/AMAN
  line3.innerText = `Gas:${data.gas ? 'ADA' : 'AMAN'} Api:${data.flame ? 'ADA' : 'AMAN'}`;

  // Baris 4: PIR:ADA/TIDAK LDR:GELAP/TERANG
  const isDark = data.ldr < 1500;
  line4.innerText = `PIR:${data.pir ? 'ADA' : 'TIDAK'} LDR:${isDark ? 'GELAP' : 'TERANG'}`;

  // Baris 5: L1:ON/OFF L2:ON/OFF K:ON/OFF
  const r1 = data.relays[0] ? 'ON' : 'OFF';
  const r2 = data.relays[1] ? 'ON' : 'OFF';
  const rK = (data.relays[2] || data.relays[3]) ? 'ON' : 'OFF';
  line5.innerText = `L1:${r1} L2:${r2} K:${rK}`;

  // Baris 6: Masuk:12 Keluar:7
  line6.innerText = `Masuk:${data.students_in} Keluar:${data.students_out}`;

  // Baris 7: WiFi:OK MQTT:OK
  line7.innerText = `WiFi:${data.wifi_connected ? 'OK' : 'OFF'} MQTT:${data.mqtt_connected ? 'OK' : 'OFF'}`;

  // Baris 8: Pesan sistem (max 21 chars)
  const pesan = (data.message || '').substring(0, 21);
  line8.innerText = pesan;
}

function renderOLEDInitial() {
  const line1 = document.getElementById('oledLine1');
  if (line1) line1.innerText = "MODE:AKTIF S:0";
  const line8 = document.getElementById('oledLine8');
  if (line8) line8.innerText = "Inisialisasi...";
}

// Connection Status UI
function updateConnectionStatusUI(status, message) {
  const statusPill = document.getElementById('connectionStatusPill');
  const statusText = document.getElementById('connectionStatusText');
  const statusDot = document.getElementById('connectionStatusDot');

  if (!statusPill || !statusText || !statusDot) return;

  if (appState.isSimulated) {
    statusText.innerText = "Simulasi";
    statusDot.className = "w-2 h-2 rounded-full bg-cyan-400 animate-pulse mr-1.5";
    statusPill.className = "inline-flex items-center px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full text-[10px] sm:text-xs font-semibold bg-cyan-500/10 text-cyan-400 border border-cyan-500/30 shrink-0";
    return;
  }

  if (status === 'connected') {
    statusText.innerText = "Terhubung";
    statusDot.className = "w-2 h-2 rounded-full bg-emerald-400 mr-1.5";
    statusPill.className = "inline-flex items-center px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full text-[10px] sm:text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 shrink-0";
  } else if (status === 'connecting' || status === 'reconnecting') {
    statusText.innerText = message || "Koneksi...";
    statusDot.className = "w-2 h-2 rounded-full bg-amber-400 animate-ping mr-1.5";
    statusPill.className = "inline-flex items-center px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full text-[10px] sm:text-xs font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/30 shrink-0";
  } else {
    statusText.innerText = "Terputus";
    statusDot.className = "w-2 h-2 rounded-full bg-rose-500 mr-1.5";
    statusPill.className = "inline-flex items-center px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full text-[10px] sm:text-xs font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/30 shrink-0";
  }
}

// Event Log Management
function appendLogUI(item) {
  const logContainer = document.getElementById('logContainer');
  if (!logContainer) return;

  const row = document.createElement('div');
  row.className = 'flex items-start gap-1.5 py-1 border-b border-slate-800/60 font-mono text-[10px] sm:text-xs';

  let typeColor = 'text-slate-400';
  let badge = 'INFO';
  if (item.type === 'rx') {
    typeColor = 'text-emerald-400';
    badge = 'RX';
  } else if (item.type === 'tx') {
    typeColor = 'text-sky-400';
    badge = 'TX';
  } else if (item.type === 'warning') {
    typeColor = 'text-amber-400';
    badge = 'WARN';
  } else if (item.type === 'error') {
    typeColor = 'text-rose-400';
    badge = 'ERR';
  } else if (item.type === 'success') {
    typeColor = 'text-emerald-300';
    badge = 'OK';
  }

  row.innerHTML = `
    <span class="text-slate-600 shrink-0">[${item.time}]</span>
    <span class="px-1 py-0.2 rounded font-bold text-[9px] bg-slate-800 ${typeColor} shrink-0">${badge}</span>
    <span class="${typeColor} break-all">${item.message}</span>
  `;

  logContainer.prepend(row);

  // Limit logs to 100 rows
  while (logContainer.children.length > 100) {
    logContainer.removeChild(logContainer.lastChild);
  }
}

// UI Event Listeners
function initUIEventListeners() {
  // 1. Simulation Mode Toggle
  const simToggle = document.getElementById('simulationToggle');
  const simControlPanel = document.getElementById('simulationControlPanel');
  
  // Ensure panel is hidden by default on app start
  if (simControlPanel) {
    simControlPanel.classList.add('hidden');
  }
  
  if (simToggle) {
    simToggle.checked = false;
    simToggle.addEventListener('change', (e) => {
      appState.isSimulated = e.target.checked;
      if (appState.isSimulated) {
        simulator.start();
        if (simControlPanel) simControlPanel.classList.remove('hidden');
        appendLogUI({ time: new Date().toLocaleTimeString(), type: 'info', message: 'Mode Simulasi Firmware ESP32 Dinyalakan' });
      } else {
        simulator.stop();
        if (simControlPanel) simControlPanel.classList.add('hidden');
        appendLogUI({ time: new Date().toLocaleTimeString(), type: 'info', message: 'Kembali ke Mode Live MQTT ESP32' });
      }
      updateConnectionStatusUI();
    });
  }

  // 2. Mode Aktif / Keamanan Toggle
  const modeToggle = document.getElementById('systemModeToggle');
  if (modeToggle) {
    modeToggle.addEventListener('change', (e) => {
      const isAuto = e.target.checked;
      sendCommand({ cmd: 'MODE', auto: isAuto });
    });
  }

  // 3. Reset All Relays to Auto Button
  const btnResetAuto = document.getElementById('btnResetAuto');
  if (btnResetAuto) {
    btnResetAuto.addEventListener('click', () => {
      sendCommand({ cmd: 'MODE', auto: true });
    });
  }

  // 4. Relay 1 to 4 Toggles
  for (let ch = 1; ch <= 4; ch++) {
    const toggle = document.getElementById(`relayToggle_${ch}`);
    if (toggle) {
      toggle.addEventListener('change', (e) => {
        const state = e.target.checked;
        sendCommand({ cmd: 'RELAY', ch: ch, state: state });
      });
    }
  }

  // 5. Simulator Controls
  initSimulatorControls();

  // 6. Settings Modal
  initSettingsModal();

  // 7. Clear Logs Button
  const btnClearLogs = document.getElementById('btnClearLogs');
  if (btnClearLogs) {
    btnClearLogs.addEventListener('click', () => {
      const container = document.getElementById('logContainer');
      if (container) container.innerHTML = '';
    });
  }
}

// Send Command via MQTT or Simulator
function sendCommand(cmdObject) {
  if (appState.isSimulated) {
    simulator.handleCommand(cmdObject);
    appendLogUI({
      time: new Date().toLocaleTimeString(),
      type: 'tx',
      message: `[Simulasi] Kontrol: ${JSON.stringify(cmdObject)}`
    });
  } else {
    mqttClient.publishCommand(cmdObject);
  }
}

// Simulator Interactivity
function initSimulatorControls() {
  // Visitor Simulation
  document.getElementById('simBtnEnter')?.addEventListener('click', () => {
    simulator.simulateStudentEnter();
    appendLogUI({ time: new Date().toLocaleTimeString(), type: 'info', message: 'Simulasi: Siswa Masuk Lab (Sensor A -> B)' });
  });

  document.getElementById('simBtnExit')?.addEventListener('click', () => {
    simulator.simulateStudentExit();
    appendLogUI({ time: new Date().toLocaleTimeString(), type: 'info', message: 'Simulasi: Siswa Keluar Lab (Sensor B -> A)' });
  });

  // Motion PIR Trigger
  document.getElementById('simBtnPIR')?.addEventListener('click', () => {
    simulator.triggerPIR(4000);
    appendLogUI({ time: new Date().toLocaleTimeString(), type: 'info', message: 'Simulasi: Sensor PIR mendeteksi pergerakan' });
  });

  // Gas Leak Toggle
  const simGas = document.getElementById('simToggleGas');
  if (simGas) {
    simGas.addEventListener('change', (e) => {
      simulator.triggerGas(e.target.checked);
      appendLogUI({ time: new Date().toLocaleTimeString(), type: e.target.checked ? 'warning' : 'info', message: `Simulasi Gas MQ-2: ${e.target.checked ? 'BAHAYA (2450 ADC)' : 'Normal'}` });
    });
  }

  // Flame / Fire Toggle
  const simFlame = document.getElementById('simToggleFlame');
  if (simFlame) {
    simFlame.addEventListener('change', (e) => {
      simulator.triggerFlame(e.target.checked);
      appendLogUI({ time: new Date().toLocaleTimeString(), type: e.target.checked ? 'error' : 'info', message: `Simulasi Sensor Api: ${e.target.checked ? 'TERDETEKSI API' : 'Aman'}` });
    });
  }

  // Dark Light Toggle
  const simDark = document.getElementById('simToggleDark');
  if (simDark) {
    simDark.addEventListener('change', (e) => {
      simulator.toggleDark(e.target.checked);
      appendLogUI({ time: new Date().toLocaleTimeString(), type: 'info', message: `Simulasi Cahaya LDR: ${e.target.checked ? 'GELAP (<1500 ADC)' : 'Terang'}` });
    });
  }

  // Temperature Slider
  const simTempSlider = document.getElementById('simSliderTemp');
  const simTempDisplay = document.getElementById('simDisplayTemp');
  if (simTempSlider && simTempDisplay) {
    simTempSlider.addEventListener('input', (e) => {
      const val = e.target.value;
      simTempDisplay.innerText = `${val}°C`;
      simulator.setTemperature(val);
    });
  }

  // Humidity Slider
  const simHumSlider = document.getElementById('simSliderHum');
  const simHumDisplay = document.getElementById('simDisplayHum');
  if (simHumSlider && simHumDisplay) {
    simHumSlider.addEventListener('input', (e) => {
      const val = e.target.value;
      simHumDisplay.innerText = `${val}%`;
      simulator.setHumidity(val);
    });
  }

  // Distance Slider
  const simDistSlider = document.getElementById('simSliderDist');
  const simDistDisplay = document.getElementById('simDisplayDist');
  if (simDistSlider && simDistDisplay) {
    simDistSlider.addEventListener('input', (e) => {
      const val = e.target.value;
      simDistDisplay.innerText = `${val} cm`;
      simulator.setDistance(val);
    });
  }
}

// Settings Modal Management
function initSettingsModal() {
  const modal = document.getElementById('settingsModal');
  const btnOpen = document.getElementById('btnOpenSettings');
  const btnClose = document.getElementById('btnCloseSettings');
  const btnSave = document.getElementById('btnSaveSettings');

  const inputHost = document.getElementById('cfgBrokerHost');
  const inputPort = document.getElementById('cfgBrokerPort');
  const inputTopicTelem = document.getElementById('cfgTopicTelemetry');
  const inputTopicCtrl = document.getElementById('cfgTopicControl');

  if (btnOpen && modal) {
    btnOpen.addEventListener('click', () => {
      if (inputHost) inputHost.value = mqttClient.options.host;
      if (inputPort) inputPort.value = mqttClient.options.port;
      if (inputTopicTelem) inputTopicTelem.value = mqttClient.options.topicTelemetry;
      if (inputTopicCtrl) inputTopicCtrl.value = mqttClient.options.topicControl;
      modal.classList.remove('hidden');
    });
  }

  if (btnClose && modal) {
    btnClose.addEventListener('click', () => {
      modal.classList.add('hidden');
    });
  }

  if (btnSave && modal) {
    btnSave.addEventListener('click', () => {
      const host = inputHost.value.trim() || 'broker.emqx.io';
      const port = parseInt(inputPort.value.trim()) || 8084;
      const topicTelem = inputTopicTelem.value.trim() || 'rpl/smartlab/telemetry';
      const topicCtrl = inputTopicCtrl.value.trim() || 'rpl/smartlab/control';

      localStorage.setItem('smartlab_broker_host', host);
      localStorage.setItem('smartlab_broker_port', port);

      mqttClient.options.host = host;
      mqttClient.options.port = port;
      mqttClient.options.useSSL = port === 8084 || location.protocol === 'https:';
      mqttClient.options.topicTelemetry = topicTelem;
      mqttClient.options.topicControl = topicCtrl;

      mqttClient.connect();
      modal.classList.add('hidden');
    });
  }
}
