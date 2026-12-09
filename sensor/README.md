# IsoStride Sensor

An open, cheap IMU logger for running technique. Each module records raw IMU data at 416–1666 Hz to a microSD card. IsoStride controls the modules, downloads their recordings and previews them over Bluetooth. Later the modules compute stride metrics and cue the runner on their own.

The specification, the decisions and the requirements are in the model (`.radical/model`, group **Sensor**):

- need *IMU sensor module*: the specification of 26 Oct 2026, verbatim, with the questions and answers since;
- ADR *Sensor app inside IsoStride*: no Python app. A Sensors screen in IsoStride talks to the modules over Web Bluetooth, and recordings go into the data folder under `.isostride/sensor/<session>/`;
- ADR *One C core for module and browser*: the file format, the commands and later the stride metrics and rules are written once in C11. They are compiled into the firmware and to WebAssembly for the replay in the browser;
- ADR *Sensor code in the monorepo*: everything lives here. CI builds the firmware and runs the core's host tests;
- state machine *Module lifecycle*: light sleep, deep sleep, standby, recording, downloading, USB.

## Hardware (prototype v0.1)

The parts are bought (9 Dec 2026); the firmware is written from scratch here.

| Part | Model |
| --- | --- |
| Microcontroller | Seeed XIAO nRF52840 (Cortex-M4F 64 MHz, BLE 5.0, LiPo charger, USB-C) |
| IMU | Adafruit LSM6DSO32 (±32 g, gyroscope ±2000 °/s, FIFO 9 kB, SPI) |
| Storage | Adafruit Micro SD SPI/SDIO 3V + an 8–64 GB card (FAT32) |
| Battery | LiPo 502030, 3.7 V, 300 mAh, with PCM |
| Case | PETG print, 62.8 × 39.2 × 14.6 mm, about 20–23 g with everything |

Wiring (SPI shared): D8 SCK, D10 MOSI, D9 MISO; D1 IMU CS, D2 SD CS, D3 IMU INT1 (wake-up); battery on BAT+/BAT− under the XIAO through the optional switch.

## Layout

The folders arrive with the stages that need them.

| Folder | What | License |
| --- | --- | --- |
| `sensor/firmware` | Arduino sketch for the XIAO nRF52840 (Seeed nRF52 core with Adafruit Bluefruit, SdFat 2.x, Adafruit TinyUSB), built by `arduino-cli` | MIT |
| `sensor/core` | the shared C11 core (no heap): file format, Control Point and Status codecs, later stride metrics and rules; host tests with a JUnit report; a WebAssembly build | MIT |
| `sensor/hardware` | wiring, parts list, the case's source and printable files | CERN-OHL-P-2.0 |
| `apps/app/lib/sensor` | Sensor Link (Web Bluetooth) and the Recording Decoder (BIN → samples, CSV) | MIT |

## Stages

Each stage leaves a module that can be taken on a run. Bluetooth is added step by step, starting with control. One pull request per stage.

| Stage | Scope | Acceptance |
| --- | --- | --- |
| 0 | Recording to the card, waking and sleeping; core: file format; decoder in IsoStride and as a script | 30 min of running with no gaps; the file decodes, a module lying flat shows about 1 g on Z |
| 1 | BLE: status, battery, START/STOP, configuration, IDENTIFY; Sensors screen: the modules | the app sees 3 modules and starts and stops all of them at once |
| 2 | Download: file list, transfer with CRC32 and resume; USB disk mode | 10 min of running downloaded over BLE in under 5 min, CRC equal to the card's copy |
| 3 | Live preview at 104 Hz, charts on the Sensors screen | 3 modules live for 5 min with no FIFO overflow in the recording |
| 4 | Time sync (SET_TIME), header v2 with role and UNIX time | jump test: modules within 2 ms |
| 5 | Speed (ZUPT) in the module + Running Speed and Cadence for the COROS PACE 4 | pace on the watch within 5 % on a track |
| 6 | Firmware update over BLE (OTA DFU) | update from the app without a cable, the module runs after the restart |
| 7 | Stride metrics in the module, Stride Metrics over BLE, symmetry on the pelvis | the module's metrics equal the core's run on the same recording in the browser (within 2 %) |
| 8 | Rules and cues: profile over BLE, vibration on the pelvis, alerts in the file | a cadence rule of 172–180 vibrates within 1 s of leaving the band, no gap in the recording |
| 9 | Studio: profile editor, curve template (second peak), replay, progress report | replay and the module's alerts give the same moments on the same run |

The requirements of stages 0 and 1 are in the model now. Those of later stages are written when their stage starts.

## Open questions

- Advertise in light sleep for 24 h (quick connection) or go to deep sleep at once (longer battery)? 24 h stands until the current in each state is measured.
- The current drawn in each state, measured on the prototype.
- Web Bluetooth limits to check on the prototype: reconnecting without the device chooser (`getDevices`), the PHY/MTU macOS negotiates and so the download rate (≥ 30 kB/s), Linux support.
