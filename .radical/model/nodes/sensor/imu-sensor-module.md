---
id: "db299f43-a8a3-427c-9a82-e06f7c501cf1"
type: "need"
label: "IMU sensor module"
kind: "brief"
source: "The runner's specification of 26 Oct 2026, pasted (its tables flattened by the paste) and translated into English, and the decisions made with the runner after it, summed up by the model."
---

IMU module specification for running analysis
26 Oct 2026
Purpose and scope
The module is an open, low-cost IMU logger for analysing running technique: it records raw data at 833–1666 Hz to the card and can be controlled, downloaded from and previewed over Bluetooth. The specification describes the v0.1 prototype (parts already ordered) and the target software version v1.0.
Configuration
Modules
What for
Minimal
1 (foot)
cadence, contact time, speed (ZUPT), impact
Basic
3 (both feet + pelvis)
as above + L/R symmetry, pelvis motion
Extended
5 (+ both shins)
as above + shin acceleration, ankle joint angle
Out of scope for v1.0: a phone app (voice cues come later), cloud analysis, a custom PCB.
1. Hardware
One module = a microcontroller with Bluetooth, a ±32 g IMU sensor, a microSD card and a LiPo battery in a PETG enclosure, about 63 × 39 × 15 mm and 20–23 g.
1.1 Components (prototype v0.1)
Part
Model
Key parameters
Microcontroller
Seeed XIAO nRF52840 (102010448)
Cortex-M4F 64 MHz, BLE 5.0, 2 MB QSPI flash, LiPo charger, USB-C, 21 × 17.5 mm
IMU sensor
Adafruit LSM6DSO32 (4692)
accelerometer ±4/8/16/32 g, gyroscope up to ±2000 °/s, ODR up to 6.66 kHz, 9 kB FIFO, SPI, motion detection
Storage
Adafruit Micro SD SPI/SDIO 3V (4682) + 8–64 GB card
SPI 16 MHz, FAT32
Battery
LiPo 502030, 3.7 V, 300 mAh, with PCM
30 × 20 × 5 mm, about 6–7 g
Switch (optional)
SS12D00
hard battery disconnect for transport
Enclosure
PETG print, body + lid
62.8 × 39.2 × 14.6 mm with lugs, 1.6 mm walls, M2×8 screw
Mounting
20 mm hook-and-loop strap
under the laces (shoe) or through a belt (pelvis)
Vibration (optional, pelvis)
10 mm 3 V vibration motor + AO3400 MOSFET + diode
pin D0, about 70 mA per pulse, about 1 g; cues while running (section 3)
1.2 Connections
XIAO
LSM6DSO32
microSD
3V3 / GND
Vin / GND
3V3 / GND
D8 (SCK)
SCL
CLK
D10 (MOSI)
SDA
DI
D9 (MISO)
DO
DO
D1
CS
–
D2
–
CS
D3
INT1 (wake-up)
–
Battery to the BAT+ / BAT− pads under the XIAO, through the switch on the positive lead. The sensor is glued rigidly to the bottom of the enclosure, its X and Y axes matching the arrows on the lid.
1.3 Hardware requirements
Parameter
Requirement
Sampling
833 Hz (default), 1666 Hz on the feet, 416 Hz on the pelvis
Range
±32 g on the feet and shins, ±16 g on the pelvis; gyroscope ±2000 °/s
Operating time
≥ 4 h of recording with BLE on; ≥ 4 weeks of sleep
Mass
≤ 25 g with the enclosure (v0.1), target ≤ 15 g (v2)
Resistance
sweat and rain (splashes); operation at 0–40 °C
Charging
USB-C, about 100 mA, about 3 h from empty
Safety
cut-off at < 3.45 V in firmware + PCM in the cell
Current draw (estimate, to be measured): recording about 8–15 mA, BLE connected an extra 1–3 mA, deep sleep from a few to a dozen or so µA.
1.4 Variant v2 (smaller)
XTSD 512 MB storage (Adafruit 4899) instead of the card, LiPo 402025 of about 150 mAh, no switch: enclosure 51 × 25 × 11.7 mm, about 13–15 g. Data downloaded only over USB or BLE.
2. Software
The software has three parts: the firmware in the module, a desktop app (control, download and preview over Bluetooth) and a decoder to CSV. Writing to the card always takes priority over Bluetooth — no BLE operation may interrupt a recording.
2.1 Module states
Motion always starts recording; the app connects in light sleep, and after 24 h without motion the module turns Bluetooth off.
State
What it does
BLE
Exit
Light sleep
sensor watches for motion, processor sleeps
advertising every 2 s, connectable
motion → Recording; connection → Standby; 24 h without activity → Deep sleep
Deep sleep
nRF52 System OFF, sensor watches for motion
off
motion or USB → restart
Standby
connected to the app, not recording
active
START command → Recording; disconnection → Light sleep
Recording
IMU data written to the card
advertising or connected, status at 1 Hz, optional live preview
2 min without motion, STOP, low battery → Light sleep or Standby
Download
sends a file over BLE
active, maximum throughput
end of file or CANCEL → Standby
USB
card visible to the computer as a drive
off
cable unplugged → Light sleep
Download and USB mode are unavailable while recording.
2.2 Firmware
• Platform: Arduino, Seeed nRF52 core (Adafruit Bluefruit), SdFat 2.x, Adafruit TinyUSB (USB drive mode).
• Sensor reading: FIFO with watermark interrupt, sensor timestamp every 8 samples, FIFO overflow marker in the stream.
• Writing: 4 kB buffer, file preallocated, sync() every 10 s (power loss = max. 10 s of data), new file after 128 MB with no gap in the recording.
• Wake-up and sleep: motion threshold 0.3 g, recording ends after 120 s without motion, recordings with < 20 s of motion are deleted.
• Configuration in the CONFIG.TXT file on the card and in flash memory; changed from the app.
• Firmware update over BLE (OTA DFU, Adafruit BLEDfu service) or USB.
• LEDs: 3× green = start, blink every 5 s = recording, 2× blue = file saved, solid blue = connected, red = error (code).
2.3 File format
RUN_xxxx.BIN files: 64 B header, then 7 B words (tag + 6 B of data) straight from the sensor's FIFO: accelerometer, gyroscope, timestamp, custom tags. Header version 2 adds:
• the UNIX time of the recording's start (ms), set from the app,
• the module's role (left foot, right foot, pelvis, left/right shin),
• the module's serial number and its full configuration (ODR, ranges).
The decoder reads both versions. Size: about 60 MB per hour at 833 Hz.
2.4 Bluetooth (GATT)
Service
UUID
Characteristics
Device Information
0x180A
firmware version, hardware version, serial number
Battery
0x180F
battery level % (read, notify)
IMU Control (custom)
128-bit
Control Point (write + indicate), Status (read, notify 1 Hz), Config (read, write), File Data (notify), Live Data (notify)
DFU
Adafruit BLEDfu
firmware update
Running Speed and Cadence
0x1814
stage 5: pace and cadence for the COROS watch
Control Point commands (1-byte code + parameters, little-endian; response via indicate: code + status):
Code
Command
Parameters
0x01
START_REC
–
0x02
STOP_REC
–
0x10
LIST_FILES
– → list: index, size, start time
0x11
GET_FILE
index, offset (resume)
0x12
CANCEL
–
0x13
DELETE_FILE
index + confirmation token
0x20
SET_TIME
UNIX time in ms
0x21
SET_CONFIG / GET_CONFIG
configuration fields
0x30
LIVE_START
preview rate, channels
0x31
LIVE_STOP
–
0x40
IDENTIFY
blink the LED for 5 s
0x41
SLEEP / REBOOT
–
Status (every 1 s): state, name of the current file, recording time, free space, battery voltage, number of FIFO overflows, error code.
2.5 Downloading data
1.  Over BLE: the app fetches the file list, then the file in packets of up to 244 B (number, offset, data). At the end, a CRC32 of the whole file. An interrupted download resumes from the last offset. Requires BLE 2M PHY, MTU 247 and Data Length Extension.
2.  Over USB (fast path): once the cable is plugged in and the module is not recording, the card appears on the computer as a drive (USB Mass Storage).
3.  Removing the card always works as the fallback.
Files that were downloaded and passed the CRC check can be deleted from the module by the app (optional, off by default).
2.6 Live preview
• Data decimated to 104 Hz (default) or 52 Hz, 6 axes, int16: about 1.3 kB/s per module, many modules at once.
• Full rate (833 Hz, about 10 kB/s) only for one module and only when it is not recording.
• Packet: number, sensor timestamp, N samples. Lost packets show up by their numbers but are not resent.
• Live per-step metrics (stage 3+): cadence, contact time, peak acceleration.
• The preview has lower priority than recording: when the BLE buffer overflows, the preview packets are dropped.
2.7 Time synchronization between modules
• The app sends SET_TIME to all modules before the run and records the connection latency; target ±2 ms.
• Fallback: 3 two-footed jumps at the start and end of the run, aligned by their peaks in the analysis.
• Later stage: the pelvis module broadcasts a sync signal every 1 s, and the feet record it.
2.8 Desktop app
• Python 3 + bleak (BLE on macOS, Windows and Linux); UI: a window with the module list and charts (e.g. PySide6 + pyqtgraph).
• Features: scanning for and connecting up to 5 modules, assigning roles, status and battery, START/STOP of all at once, configuration, live chart preview, downloading with a progress bar, automatic decoding to CSV, session export (a folder with the files of all modules + a JSON session description file).
• Command-line mode for scripts: imu scan, imu pull --all, imu live left_foot.
• Phone app: out of scope for v1.0 (same protocol, so it can be added later).
3. Real-time cues (biofeedback)
The modules themselves judge every step against the limits set in Studio and, within about 1 s, give the runner a cue (vibration, sound, an alert on the watch), with no phone and no connection to a computer during the run.
Studio works before and after the run; during the run, decisions are made only in the modules.
3.1 Workflow
1.  Measurement: the runner does a diagnostic run (e.g. 20–30 min at different paces) with 3–5 modules.
2.  Analysis in Studio: a coach or the runner reviews the metrics and the stride phase curves, compares them with norms and earlier runs, and picks 1–3 things to improve.
3.  Limit profile: Studio turns the goals into rules (e.g. cadence 172–180, tibial impact peak ≤ 8 g, shape of the second peak within the template band).
4.  Simulation (replay): Studio runs the rules over recorded runs and shows how many alarms there would have been and when, so the thresholds are tuned before the run, not during it.
5.  Upload: the profile goes to the modules over BLE and is stored in flash memory.
6.  Run: the modules compute metrics every step, evaluate the rules and send cues; every alarm is also stored in the data file.
7.  Review: after the run, Studio shows how often alarms came and whether the metric improved; later runs narrow the limits.
3.2 Metrics computed in the module (every step)
Module
Metric
Unit
Foot
cadence, contact time, flight time
steps/min, ms
Foot
impact peak, loading rate
g, g/s
Foot
foot angle at landing (heel / midfoot / forefoot), pronation: range and velocity
°, °/s
Foot
stride length and speed (ZUPT)
m, m/s
Shin
peak tibial acceleration
g
Pelvis
vertical oscillation, pelvic drop, rotation, braking
cm, °, g
Pelvis (aggregator)
L/R symmetry: contact time, impact
%
Each
stance phase profile: the signal's curve in the step window
32-point vector
The pelvis module collects the metrics from the feet over BLE (it is also the central device for the feet), so it computes the symmetry and decides the cues for the whole body.
3.3 Rule types
Type
Example
How it works
Threshold
impact peak > 8 g
value above or below a limit
Band
cadence outside 172–180
value outside the min–max range
Symmetry
L/R contact time difference > 4%
comparison of two modules
Curve profile
shape of the second peak outside the template band
comparison of the step's curve with the template from Studio
Trend
contact time rises > 5% relative to the first 10 min
fatigue detection
Curve profile (e.g. the second peak): from good steps, Studio derives a template of the stance phase curve (e.g. the vertical acceleration of the pelvis or the foot, rescaled to 32 points from landing to toe-off) and a tolerance band around it. The module compares every step with the template and computes:
• the height of the first and second peaks and their ratio,
• the timing of the second peak within the contact phase (%),
• the deviation from the template (RMS) and the share of points outside the band.
An alarm is raised when any of these features falls outside the limit set in Studio.
Every rule also has: a window (e.g. 8 of the last 10 steps outside the limit), hysteresis, a gap between cues (45 s by default), a warm-up (e.g. active from the 5th minute), the pace range in which it works, a priority and a cue pattern. Only the cue with the highest priority is active at a time, so the runner is not flooded with signals.
3.4 Cue channels
Channel
What it conveys
Requires
Vibration in the pelvis module
a vibration pattern per rule (e.g. 2 short = cadence, 1 long = impact)
10 mm vibration motor + MOSFET transistor + diode, pin D0 (about 1 g, about 70 mA per pulse)
COROS Pace 4 watch
cadence and pace alerts through the watch's native alerts
Running Speed and Cadence profile (stage 5)
Phone + headphones
a voice message, e.g. "shorter stride"
mobile app (later stage)
Recording
every alarm as a marker in the file
nothing extra
3.5 BLE protocol (additional characteristics)
Characteristic
Direction
Content
Profile
write / read
the rule profile in binary format (up to 4 kB, sent in parts with CRC), the profile's name and version
Stride Metrics
notify
the metrics of every step (about 20 B), for the pelvis aggregator and the preview in the app
Alerts
notify
rule id, value, level, time
New Control Point commands: PROFILE_ACTIVATE, PROFILE_DISABLE, CUE_TEST (trying out a vibration pattern). Studio stores the profile as JSON and sends its binary version to the module.
3.6 Requirements
• Latency from a rule's condition being met to the cue: ≤ 1 s.
• Rule evaluation must not cause FIFO overflows in the recording.
• Up to 16 rules per profile, up to 4 profiles in the module's memory.
• A rule's result in the module must match the result of the same rule in the Studio simulation (the same algorithms in C and Python, shared test data).
4. Non-functional requirements and constraints
The biggest constraint is Bluetooth throughput: an hour of running (60 MB) downloads over BLE in about 10–30 minutes, and over USB in about 1 minute.
Area
Requirement
Recording continuity
0 FIFO overflows at 833 Hz with BLE status on; at 1666 Hz rare ones are allowed, reported in the file
Data loss
a power cut loses at most the last 10 s of the recording
BLE download
≥ 30 kB/s with 2M PHY and MTU 247 (measured on a Mac); resume from the offset
Integrity
CRC32 of every downloaded file, matching the copy on the card
Live preview
latency < 200 ms, 3 modules at 104 Hz each at the same time
Synchronization
time difference between modules ≤ 2 ms (jump test)
Battery
run time as in 1.3; a warning in the app at < 20%
BLE security
pairing (bonding) with a trusted computer; files deleted only with a confirmation token
Openness
firmware, app and decoder code and the enclosure files under an open-source license (e.g. MIT; CERN-OHL for hardware)
Constraints known up front: BLE and recording share one processor, so full-rate preview during recording is not supported; the sensor has no magnetometer, so rotation in the horizontal plane drifts.
5. Stages and acceptance criteria
Each stage ends with a module that works for running; Bluetooth is added gradually, starting with control.
Stage
Scope
Acceptance criterion
0
Writing to the card, waking and sleeping, decoder (firmware v0.1: ready, not verified on hardware)
30 min of running with no gaps; the file decodes, and a module lying flat shows about 1 g on the Z axis
1
BLE: status, battery, START/STOP, configuration, IDENTIFY; app: module list
the app sees 3 modules and starts and stops recording on all of them at once
2
Downloading: file list, download with CRC and resume; USB drive mode
10 min of running downloaded over BLE in < 5 min, CRC matching the file on the card
3
Live preview at 104 Hz, charts in the app
3 modules live for 5 min with no FIFO overflows in the recording
4
Time synchronization (SET_TIME), v2 header with role and UNIX time
jump test: difference between modules ≤ 2 ms
5
Speed (ZUPT) in the module + Running Speed and Cadence for COROS Pace 4
pace on the watch within 5% on an athletics track
6
Firmware update over BLE (OTA DFU)
update from the app without a cable; the module works after the restart
7
Per-step metrics in the module (foot, shin, pelvis), Stride Metrics over BLE, symmetry aggregator on the pelvis
metrics from the module match a Python analysis of the same recording (difference ≤ 2%)
8
Rules and alarms: profile over BLE, vibration in the pelvis module, alarm markers in the file
a cadence rule of 172–180 gives a vibration ≤ 1 s after leaving the band, with no gaps in the recording
9
Studio: profile editor, curve template (second peak), rule simulation on recordings, progress report
the Studio simulation and the module's alarms on the same run give the same alarm moments
Open questions:
[ ] In light sleep, should the module advertise for 24 h (fast connection) or go into deep sleep at once (longer battery life)?
[ ] Current draw to be measured on the prototype in every state.
[ ] The app's GUI library: PySide6 + pyqtgraph, or a browser app (Web Bluetooth in Chrome)?

Decisions made with the runner after the specification, summed up by the model:

- The runner chose to control, download and preview the modules from a Sensors screen inside IsoStride over Web Bluetooth, with the command line as a Node script.
- The runner decided that the stride algorithms are written once in C and also compiled to WebAssembly, so that the module and the replay run the same code.
- The runner chose to keep the module's firmware, hardware files and decoder in the IsoStride monorepo under sensor/, with one model and one CI that also builds the firmware.
