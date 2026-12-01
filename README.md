# RPL SMART LABORATORY - IoT SMART BUILDING WEB DASHBOARD

Web dashboard interaktif, modern, dan responsif untuk sistem monitoring & otomasi laboratorium berbasis ESP32 DevKit V1 (38-Pin). Dashboard ini dibangun dengan teknologi **HTML5, Tailwind CSS, JavaScript (ES6+), MQTT over WebSockets, dan Chart.js**.

---

## 🌟 Fitur Utama Dashboard

1. **Sinkronisasi Penuh dengan Firmware ESP32 (`esp32.ino`)**:
   - **Topik MQTT**:
     - Telemetry: `rpl/smartlab/telemetry` (diterima per 1500 ms)
     - Kontrol: `rpl/smartlab/control` (perintah kontrol relay & mode)
   - **Broker MQTT**: `broker.emqx.io` (Port WebSocket SSL `8084` / Non-SSL `8083`)

2. **Dua Mode Sistem**:
   - **Mode Aktif (Otomatis Ruangan)**:
     - **Lampu 1 (PIN 23)**: Otomatis menyala saat PIR mendeteksi pergerakan (tahan 5 detik / `PIR_HOLD_MS`).
     - **Lampu 2 (PIN 19)**: Otomatis menyala jika intensitas cahaya LDR < 1500 ADC (Gelap).
     - **Kipas 1 & 2 (PIN 16 & 17)**: Otomatis menyala jika suhu $\ge 31^\circ\text{C}$ atau kelembapan $> 60\%$.
     - **Manual Override**: Pengguna dapat menyalakan/mematikan masing-masing relay via dashboard.
   - **Mode Nonaktif / Keamanan (Armed)**:
     - Sistem mendeteksi penyusup menggunakan PIR, IR Barrier, atau Ultrasonik pintu.
     - Jika terdeteksi penyusup, Lampu 1 & 2 dipaksa menyala, Buzzer berbunyi, dan LED Merah aktif.
     - Firmware ESP32 menolak kontrol manual relay saat mode keamanan aktif (dilengkapi proteksi otomatis pada dashboard).

3. **Virtual Display OLED 0.96" (SSD1306 128x64)**:
   - Menampilkan visualisasi persis 8 baris tampilan layar fisik OLED I2C (`0x3C`) pada ESP32:
     - Baris 1: Mode & Jumlah Siswa di Lab
     - Baris 2: Suhu & Kelembapan Ruang
     - Baris 3: Status Gas & Api
     - Baris 4: Status PIR & LDR
     - Baris 5: Status Output Relay (L1, L2, K)
     - Baris 6: Jumlah Siswa Masuk & Keluar
     - Baris 7: Status Koneksi WiFi & MQTT
     - Baris 8: Pesan Status Sistem

4. **Sistem Penghitung Pengunjung Cerdas (Door Counter)**:
   - Menggunakan urutan sensor **A (IR Barrier luar pintu)** dan **B (Ultrasonik HC-SR04 dalam pintu)** dengan timeout 1500 ms:
     - Urutan `A -> B`: Siswa Masuk Lab
     - Urutan `B -> A`: Siswa Keluar Lab
   - Menghitung total siswa di dalam lab: $\max(0, \text{Masuk} - \text{Keluar})$.

5. **Indikator Fisik & Peringatan Bahaya**:
   - Status RGB LED ESP32 (Merah PIN 13, Kuning PIN 14, Hijau PIN 15).
   - Indikator Buzzer Darurat (PIN 33) dengan Web Audio synthesizer simulator.
   - Status Sensor Kebocoran Gas MQ-2 (PIN 34) & Sensor Api Flame (PIN 26).

6. **Grafik Real-time (Chart.js)**:
   - Grafik Fluktuasi Suhu (°C) & Kelembapan (% RH).
   - Grafik Analog ADC Sensor Gas MQ-2 & Sensor Cahaya LDR (0 - 4095 ADC).

7. **Simulator Firmware Terintegrasi (Tanpa Hardware)**:
   - Tombol toggle mode **Simulasi** untuk menguji coba logika dan alur sistem ketika alat fisik ESP32 belum terhubung:
     - Simulasi Siswa Masuk/Keluar.
     - Simulasi Pergerakan PIR.
     - Simulasi Kebocoran Gas & Deteksi Api.
     - Slider penyesuaian Suhu, Kelembapan, dan Jarak Ultrasonik.

8. **Log Aktivitas & MQTT Raw Inspector**:
   - Menampilkan paket data JSON telemetry (RX) dan perintah kontrol (TX) secara real-time.

---

## 📁 Struktur Berkas

```
d:\proyek iot\smart-rpl\
├── index.html          # Halaman Dashboard Utama (Tailwind CSS, Icons, Responsive)
├── css\
│   └── style.css       # Custom styling, efek glow neon, virtual OLED font & styling
├── js\
│   ├── app.js          # Logika UI, grafik Chart.js, audio synthesizer, state management
│   ├── mqtt-client.js  # Komunikasi MQTT over WebSocket (broker.emqx.io)
│   └── simulator.js    # Mesin simulator firmware ESP32 lengkap
├── esp32\
│   └── esp32.ino       # Firmware C++ ESP32 DevKit V1 38-Pin
└── README.md           # Panduan penggunaan
```

---

## 🚀 Cara Menjalankan Dashboard

1. **Buka Langsung di Browser**:
   - Cukup klik dua kali berkas [index.html](file:///d:/proyek%20iot/smart-rpl/index.html) di peramban (Chrome, Edge, Firefox, dsb).
   
2. **Atau Melalui Local Server (Opsional)**:
   - Menggunakan extension *Live Server* pada VS Code.
   - Atau via Python:
     ```bash
     cd "d:\proyek iot\smart-rpl"
     python -m http.server 8080
     ```
     Kemudian buka `http://localhost:8080` di browser.

---

## 📡 Protokol Kontrol MQTT

Dashboard mengirimkan payload JSON ke topik `rpl/smartlab/control`:

| Perintah | Payload JSON | Keterangan |
| :--- | :--- | :--- |
| **Kontrol Relay** | `{"cmd":"RELAY", "ch":1, "state":true}` | Mengontrol Lampu 1, Lampu 2, Kipas 1, Kipas 2 (`ch`: 1-4) |
| **Kontrol Mode** | `{"cmd":"MODE", "auto":true}` | Mengubah mode antara Otomatis (Aktif) atau Nonaktif |
| **Kontrol Keamanan** | `{"cmd":"ARM", "armed":true}` | Mengaktifkan Mode Keamanan / Deteksi Intrusi Penyusup |
