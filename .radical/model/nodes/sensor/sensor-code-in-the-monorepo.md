---
id: "e49528cd-190e-4f7b-8bc1-b8757f270ba3"
type: "adr"
label: "Sensor code in the monorepo"
alternatives: "A repository of its own (isostride/sensor) with its own CI and model; IsoStride reading its files and protocol as an outside system."
concern: "Where the module's code and hardware live and how they are checked"
consequences: "One model, one pull request for a change that spans the module and the app (a new command, a new header field). The firmware's build needs the Seeed nRF52 board package in CI, cached. Firmware releases (UF2 and the DFU package) are built from a tag."
context: "The specification wants the firmware, the app, the decoder and the case files open source (\"e.g. MIT; CERN-OHL for hardware\"). IsoStride's repository is public under MIT, holds the model in .radical and checks every pull request in CI before master."
date: "2026-12-09"
decision: "We will keep the module in the IsoStride monorepo under sensor/: sensor/firmware (the Arduino sketch for the Seeed XIAO nRF52840, platform Seeed nRF52 with Adafruit Bluefruit, SdFat 2.x, Adafruit TinyUSB, as the specification names), sensor/core (the shared C core), sensor/hardware (wiring, parts list, the PETG case's source and printable files, under CERN-OHL-P-2.0, the model's choice of the CERN-OHL variants as the one closest to MIT). The app's side stays in apps/app. CI gets a job that builds the firmware with arduino-cli for the XIAO nRF52840 and runs the core's host tests; the model's one check reads their report beside the app's."
status: "proposed"
---
