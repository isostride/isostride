// Bring-up test of one sensor module (prototype v0.1), before the real firmware.
//
// Checks each part on its own and prints PASS or FAIL for it on the USB serial port (115200):
//   1. the XIAO's RGB LED (red, green, blue in turn: look at it);
//   2. the battery's voltage (needs the LiPo on BAT+/BAT-; charging current set to 100 mA);
//   3. the LSM6DSO32 over SPI: WHO_AM_I = 0x6C, then acceleration and rotation at 104 Hz
//      (lying flat: about +1 g on Z, the rest near 0);
//   4. the IMU's INT1 wire on D3: data-ready pulses at about 104 per second;
//   5. the microSD card over SPI: its size, then 4 MB written in 4 kB blocks to a file reserved
//      in advance, the write rate, the file read back and compared, and deleted.
// At the end the LED stays green if everything passed, red otherwise.
//
// Wiring (specification 1.2): D8 SCK, D10 MOSI, D9 MISO shared by both boards; D1 IMU CS, D2 SD CS,
// D3 IMU INT1; 3V3 and GND to both boards.
//
// Build and upload: arduino-cli compile --fqbn Seeeduino:nrf52:xiaonRF52840 sensor/firmware/bringup
//                   arduino-cli upload -p <port> --fqbn Seeeduino:nrf52:xiaonRF52840 sensor/firmware/bringup
// Then: arduino-cli monitor -p <port> -c baudrate=115200

#include <Arduino.h>
#include <SPI.h>
#include <SdFat.h>

static const uint8_t IMU_CS = D1;
static const uint8_t SD_CS = D2;
static const uint8_t IMU_INT1 = D3;

// LSM6DSO32 registers.
static const uint8_t REG_INT1_CTRL = 0x0D;
static const uint8_t REG_WHO_AM_I = 0x0F;
static const uint8_t REG_CTRL1_XL = 0x10;
static const uint8_t REG_CTRL2_G = 0x11;
static const uint8_t REG_CTRL3_C = 0x12;
static const uint8_t REG_OUTX_L_G = 0x22;
static const uint8_t WHO_AM_I_VALUE = 0x6C;

// 104 Hz; accelerometer +-16 g (0.488 mg/LSB), gyroscope +-2000 dps (70 mdps/LSB).
static const uint8_t CTRL1_XL_104HZ_16G = 0x4C;
static const uint8_t CTRL2_G_104HZ_2000DPS = 0x4C;
static const float ACC_G_PER_LSB = 0.000488f;
static const float GYR_DPS_PER_LSB = 0.070f;

static const SPISettings IMU_SPI(8000000, MSBFIRST, SPI_MODE3);

static int failures = 0;

static void result(const char* name, bool ok, const char* detail) {
  Serial.print(ok ? "PASS  " : "FAIL  ");
  Serial.print(name);
  Serial.print(": ");
  Serial.println(detail);
  if (!ok) failures++;
}

// The XIAO's LEDs light when their pin is LOW.
static void leds(bool red, bool green, bool blue) {
  digitalWrite(LED_RED, red ? LOW : HIGH);
  digitalWrite(LED_GREEN, green ? LOW : HIGH);
  digitalWrite(LED_BLUE, blue ? LOW : HIGH);
}

static uint8_t imuRead(uint8_t reg) {
  SPI.beginTransaction(IMU_SPI);
  digitalWrite(IMU_CS, LOW);
  SPI.transfer(reg | 0x80);
  uint8_t value = SPI.transfer(0x00);
  digitalWrite(IMU_CS, HIGH);
  SPI.endTransaction();
  return value;
}

static void imuReadMany(uint8_t reg, uint8_t* out, size_t n) {
  SPI.beginTransaction(IMU_SPI);
  digitalWrite(IMU_CS, LOW);
  SPI.transfer(reg | 0x80);
  for (size_t i = 0; i < n; i++) out[i] = SPI.transfer(0x00);
  digitalWrite(IMU_CS, HIGH);
  SPI.endTransaction();
}

static void imuWrite(uint8_t reg, uint8_t value) {
  SPI.beginTransaction(IMU_SPI);
  digitalWrite(IMU_CS, LOW);
  SPI.transfer(reg & 0x7F);
  SPI.transfer(value);
  digitalWrite(IMU_CS, HIGH);
  SPI.endTransaction();
}

static void checkLeds() {
  Serial.println("LED: red, green, blue for 1 s each - watch the XIAO.");
  leds(true, false, false); delay(1000);
  leds(false, true, false); delay(1000);
  leds(false, false, true); delay(1000);
  leds(false, false, false);
  result("LED", true, "shown (not measurable: check by eye)");
}

static void checkBattery() {
  pinMode(PIN_CHARGING_CURRENT, OUTPUT);
  digitalWrite(PIN_CHARGING_CURRENT, LOW);  // 100 mA charging instead of 50 mA
  pinMode(VBAT_ENABLE, OUTPUT);
  digitalWrite(VBAT_ENABLE, LOW);  // connects the divider to PIN_VBAT
  analogReference(AR_INTERNAL_3_0);
  analogReadResolution(12);
  delay(10);
  uint32_t sum = 0;
  for (int i = 0; i < 16; i++) sum += analogRead(PIN_VBAT);
  // Divider 1 M / 510 k on the XIAO: Vbat = Vpin * 1510 / 510.
  float volts = (sum / 16.0f) / 4095.0f * 3.0f * 1510.0f / 510.0f;
  char detail[64];
  snprintf(detail, sizeof detail, "%.2f V (expected 3.0-4.2 V with the LiPo on BAT+/BAT-)", volts);
  result("battery", volts > 3.0f && volts < 4.35f, detail);
}

static volatile uint32_t int1Pulses = 0;
static void onInt1() { int1Pulses++; }

static bool checkImu() {
  uint8_t who = imuRead(REG_WHO_AM_I);
  char detail[96];
  snprintf(detail, sizeof detail, "WHO_AM_I = 0x%02X (expected 0x%02X)", who, WHO_AM_I_VALUE);
  result("IMU on SPI", who == WHO_AM_I_VALUE, detail);
  if (who != WHO_AM_I_VALUE) return false;

  imuWrite(REG_CTRL3_C, 0x01);  // software reset
  delay(50);
  imuWrite(REG_CTRL3_C, 0x44);  // block data update, address auto-increment
  imuWrite(REG_CTRL1_XL, CTRL1_XL_104HZ_16G);
  imuWrite(REG_CTRL2_G, CTRL2_G_104HZ_2000DPS);
  delay(200);

  float acc[3] = {0, 0, 0}, gyr[3] = {0, 0, 0};
  const int n = 50;
  for (int i = 0; i < n; i++) {
    uint8_t raw[12];
    imuReadMany(REG_OUTX_L_G, raw, 12);  // gyro X, Y, Z then accelerometer X, Y, Z
    for (int axis = 0; axis < 3; axis++) {
      gyr[axis] += (int16_t)(raw[2 * axis] | (raw[2 * axis + 1] << 8)) * GYR_DPS_PER_LSB;
      acc[axis] += (int16_t)(raw[6 + 2 * axis] | (raw[6 + 2 * axis + 1] << 8)) * ACC_G_PER_LSB;
    }
    delay(10);
  }
  for (int axis = 0; axis < 3; axis++) { acc[axis] /= n; gyr[axis] /= n; }
  float magnitude = sqrtf(acc[0] * acc[0] + acc[1] * acc[1] + acc[2] * acc[2]);
  snprintf(detail, sizeof detail, "acc %.3f %.3f %.3f g, |acc| %.3f g; gyro %.1f %.1f %.1f dps",
           acc[0], acc[1], acc[2], magnitude, gyr[0], gyr[1], gyr[2]);
  result("IMU at rest (|acc| about 1 g, gyro near 0)",
         fabsf(magnitude - 1.0f) < 0.1f && fabsf(gyr[0]) < 10 && fabsf(gyr[1]) < 10 && fabsf(gyr[2]) < 10, detail);
  snprintf(detail, sizeof detail, "Z = %.3f g (lying flat, top up: about +1 g)", acc[2]);
  result("IMU flat on Z", fabsf(acc[2] - 1.0f) < 0.1f, detail);
  return true;
}

static void checkInt1() {
  pinMode(IMU_INT1, INPUT);
  imuWrite(REG_INT1_CTRL, 0x01);  // accelerometer data-ready on INT1
  attachInterrupt(digitalPinToInterrupt(IMU_INT1), onInt1, RISING);
  int1Pulses = 0;
  uint8_t discard[12];
  uint32_t start = millis();
  while (millis() - start < 1000) {
    imuReadMany(REG_OUTX_L_G, discard, 12);  // reading the data clears data-ready for the next pulse
    delay(2);
  }
  detachInterrupt(digitalPinToInterrupt(IMU_INT1));
  imuWrite(REG_INT1_CTRL, 0x00);
  char detail[64];
  snprintf(detail, sizeof detail, "%lu pulses in 1 s (expected about 104)", (unsigned long)int1Pulses);
  result("IMU INT1 on D3", int1Pulses > 80 && int1Pulses < 130, detail);
}

static SdFat sd;
static uint8_t block[4096];

static void checkCard() {
  if (!sd.begin(SdSpiConfig(SD_CS, SHARED_SPI, SD_SCK_MHZ(16)))) {
    char detail[64];
    snprintf(detail, sizeof detail, "no card or no answer (error code 0x%02X)", sd.card()->errorCode());
    result("card", false, detail);
    return;
  }
  char detail[96];
  uint64_t bytes = (uint64_t)sd.card()->sectorCount() * 512;
  snprintf(detail, sizeof detail, "%.1f GB, %s", bytes / 1e9, sd.fatType() == 32 ? "FAT32" : sd.fatType() == FAT_TYPE_EXFAT ? "exFAT" : "FAT16/12");
  result("card", sd.fatType() == 32, detail);

  const uint32_t total = 4UL * 1024 * 1024;
  const char* name = "BRINGUP.BIN";
  sd.remove(name);
  FsFile file;
  if (!file.open(name, O_RDWR | O_CREAT | O_TRUNC) || !file.preAllocate(total)) {
    result("card write", false, "cannot create or reserve the test file");
    return;
  }
  uint32_t start = millis();
  for (uint32_t written = 0; written < total; written += sizeof block) {
    for (size_t i = 0; i < sizeof block; i++) block[i] = (uint8_t)((written + i) * 31 + 7);
    if (file.write(block, sizeof block) != sizeof block) {
      result("card write", false, "a write failed");
      file.close();
      return;
    }
  }
  file.sync();
  uint32_t ms = millis() - start;
  float kbps = total / 1024.0f / (ms / 1000.0f);
  snprintf(detail, sizeof detail, "%.0f kB/s (1666 Hz needs about 25 kB/s)", kbps);
  result("card write", kbps > 100, detail);

  file.rewind();
  bool same = true;
  for (uint32_t read = 0; read < total && same; read += sizeof block) {
    if (file.read(block, sizeof block) != (int)sizeof block) { same = false; break; }
    for (size_t i = 0; i < sizeof block; i++) {
      if (block[i] != (uint8_t)((read + i) * 31 + 7)) { same = false; break; }
    }
  }
  file.close();
  sd.remove(name);
  result("card read back", same, same ? "4 MB equal to what was written" : "the data read back differs");
}

void setup() {
  pinMode(LED_RED, OUTPUT);
  pinMode(LED_GREEN, OUTPUT);
  pinMode(LED_BLUE, OUTPUT);
  leds(false, false, false);
  pinMode(IMU_CS, OUTPUT);
  digitalWrite(IMU_CS, HIGH);
  pinMode(SD_CS, OUTPUT);
  digitalWrite(SD_CS, HIGH);
  SPI.begin();

  Serial.begin(115200);
  while (!Serial && millis() < 10000) delay(10);
  Serial.println();
  Serial.println("IsoStride sensor bring-up");

  checkLeds();
  checkBattery();
  if (checkImu()) checkInt1();
  checkCard();

  Serial.println(failures == 0 ? "ALL PASSED" : "SOME FAILED");
  leds(failures != 0, failures == 0, false);
}

void loop() {}
