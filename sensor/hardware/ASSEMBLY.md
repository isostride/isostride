# Assembling a module (prototype v0.1)

One kit: Seeed XIAO nRF52840, Adafruit LSM6DSO32 (4692), Adafruit Micro SD SPI/SDIO 3V (4682), a microSD card of 8–64 GB, LiPo 502030 (300 mAh, with PCM), optionally the SS12D00 switch, the PETG case and an M2×8 screw.

The module is put together twice. It is first built on a breadboard with header pins, where every wire can be moved and each part is checked on its own by the bring-up test. It goes into the case with short wires only after the test passes. With a single kit, a wrong solder joint inside the case costs the most to undo.

## You need

- a soldering iron (fine tip, about 330 °C for leaded solder, 360 °C for lead-free), thin solder (0.5–0.8 mm), flux;
- a breadboard and male–male jumper wires;
- header pins (the Adafruit boards come with them; the XIAO usually does too);
- thin silicone wire (28–30 AWG) for the case;
- a multimeter;
- a USB-C cable that carries data, not only charge.

## 1. Header pins

1. Solder the header pins to the LSM6DSO32 board, the microSD board and the XIAO. The long side of the pins faces down, into the breadboard. A trick that keeps them straight: put the pins into the breadboard first, lay the board on them, then solder.
2. Do not solder anything to the XIAO's pads underneath (BAT+, BAT−) yet.
3. Check with the multimeter that no two neighbouring pins are shorted, above all 3V3 and GND.

## 2. Breadboard wiring

Following the specification (1.2). Both boards share the SPI bus; each has its own chip select. The same as a drawing: [wiring.svg](wiring.svg).

![Wiring of the sensor module](wiring.svg)

| XIAO | LSM6DSO32 | microSD | Wire |
| --- | --- | --- | --- |
| 3V3 | Vin | 3V | power |
| GND | GND | GND | ground |
| D8 (SCK) | SCL | CLK | clock |
| D10 (MOSI) | SDA | SI (DI) | data to the boards |
| D9 (MISO) | DO | SO (DO) | data from the boards |
| D1 | CS | – | IMU chip select |
| D2 | – | CS | card chip select |
| D3 | INT1 | – | IMU wake-up |

The LSM6DSO32's SCL and SDA are its I²C names. A low CS switches the board to SPI, where SCL is the clock, SDA the data in and DO the data out. Leave its 3Vo, INT2 and the card board's DET unconnected.

Power everything from the XIAO's 3V3, never from 5V. The Adafruit microSD board 4682 is for 3 V only.

## 3. Bring-up test

The sketch `sensor/firmware/bringup` checks each part and prints PASS or FAIL. It takes these steps:

1. Format the card as FAT32 (on a Mac: Disk Utility → MS-DOS (FAT), scheme Master Boot Record) and put it in the board.
2. Connect the XIAO by USB-C, then build and upload:
   ```
   arduino-cli compile --fqbn Seeeduino:nrf52:xiaonRF52840 sensor/firmware/bringup
   arduino-cli upload -p /dev/cu.usbmodem<…> --fqbn Seeeduino:nrf52:xiaonRF52840 sensor/firmware/bringup
   arduino-cli monitor -p /dev/cu.usbmodem<…> -c baudrate=115200
   ```
   If the port does not appear, double-tap the XIAO's reset button: it enters its bootloader, shows up as a disk, and an upload then finds it.
3. Lay the IMU board flat, component side up, and watch the output:
   - **LED**: red, green and blue in turn (check by eye);
   - **battery**: FAIL until the LiPo is connected (step 4);
   - **IMU on SPI**: WHO_AM_I = 0x6C. A FAIL here means the SPI wires or CS (D1);
   - **IMU at rest / flat on Z**: about 1 g in total and about +1 g on Z;
   - **IMU INT1 on D3**: about 104 pulses a second;
   - **card**, **card write** (well over 25 kB/s), **card read back**.
4. Battery: first measure the cell with the multimeter and find which wire is + (the colours of a cell's wires are not always red for +). Solder + to the XIAO's BAT+ pad and − to BAT−, with the switch on + if you fit it. Run the test again: the battery should read 3.0–4.2 V, and the XIAO's charging LED lights while USB is plugged in. Charging current is set to 100 mA.

Every line PASS (except the LED, which is checked by eye) means the parts and the wiring are good.

## 4. Into the case

Only after a full PASS on the breadboard:

1. Take the header pins off, or cut them short, and replace the jumpers with short silicone wires along the same table.
2. Glue the IMU board rigidly to the bottom of the case, with its X and Y axes matching the arrows on the lid. A loose sensor adds its own vibration to every impact.
3. Run the bring-up test again in the case before closing it.
