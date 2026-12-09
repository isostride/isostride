---
id: "624bea3f-d208-4cb2-85f0-c8944b066326"
type: "container"
label: "Module Firmware"
technology: "C++, Arduino, Seeed nRF52 core (Adafruit Bluefruit), SdFat 2.x, Adafruit TinyUSB"
---

Runs on the XIAO nRF52840: reads the LSM6DSO32's FIFO on its watermark interrupt and writes it to the card, wakes on motion and sleeps when still, keeps CONFIG.TXT, serves the GATT services (Device Information, Battery, IMU Control, later DFU and Running Speed and Cadence), shows its state on the LED. Writing to the card always comes before Bluetooth. Code in sensor/firmware.
