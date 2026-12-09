---
id: "6a8516c9-c797-4f4a-b9f2-9e6be79a982f"
type: "adr"
label: "Sensor app inside IsoStride"
alternatives: "Python 3 + bleak + PySide6/pyqtgraph as in the specification: full control of BLE, a second app and stack to keep. Python now for the hardware stages, IsoStride later: two apps for the same protocol."
concern: "Where the modules are controlled, downloaded and analysed"
consequences: "One app for runs and sensors; no Python to install. Web Bluetooth sets limits the Python app would not have, each checked on the prototype in its stage: the runner picks each module once in the browser's device chooser (a page cannot scan freely; reconnecting without the chooser through getDevices may need a Chrome flag); the page cannot set the PHY, MTU or connection interval, so the download rate of at least 30 kB/s depends on what macOS negotiates with the module (stage 2); the tab must stay open while downloading. The protocol stays the specification's, so a phone app or a Python tool can be written later against it."
context: "The specification (2.8) plans a desktop app in Python 3 with bleak and PySide6 + pyqtgraph, and leaves open \"PySide6 + pyqtgraph czy aplikacja w przeglądarce (Web Bluetooth w Chrome)?\". IsoStride already runs only in Chrome, Edge and Opera, with no server, and keeps everything in the runner's folder through the File System Access API; the recordings are to be analysed beside the runs of the same day."
date: "2026-12-09"
decision: "We will control, download and preview the modules from IsoStride itself, on a Sensors screen, over Web Bluetooth (component Sensor Link in the Web App): up to 5 modules with their roles, status and battery, START/STOP of all at once, configuration, IDENTIFY; later download with CRC and resume, live preview, SET_TIME and the Studio of section 3. Recordings are written into the data folder under .isostride/sensor/<session>/ (RUN_xxxx.BIN as the module wrote it and session.json), decoded by the Recording Decoder in the Processing Worker. The command line of the specification (imu scan, imu pull --all, imu live left_foot) is a Node script reusing Sensor Link's code over the npm package webbluetooth, which gives Node the browser's API."
status: "proposed"
---
