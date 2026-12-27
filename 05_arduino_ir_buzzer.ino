const int IR_SENSOR_PIN = 2;
const int BUZZER_PIN = 8;
const unsigned long DEBOUNCE_MS = 250;
const unsigned long BUZZER_ON_MS = 400;

int previousSensorState = HIGH;
unsigned long lastTriggerTime = 0;

void setup() {
  pinMode(IR_SENSOR_PIN, INPUT);
  pinMode(BUZZER_PIN, OUTPUT);
  digitalWrite(BUZZER_PIN, LOW);
  Serial.begin(9600);
}

void loop() {
  int currentSensorState = digitalRead(IR_SENSOR_PIN);
  unsigned long now = millis();

  if (previousSensorState == HIGH && currentSensorState == LOW) {
    if (now - lastTriggerTime >= DEBOUNCE_MS) {
      Serial.println("DETECTED");
      lastTriggerTime = now;
    }
  }
  previousSensorState = currentSensorState;

  while (Serial.available() > 0) {
    char command = (char)Serial.read();
    if (command == 'B') {
      digitalWrite(BUZZER_PIN, HIGH);
      delay(BUZZER_ON_MS);
      digitalWrite(BUZZER_PIN, LOW);
    } else if (command == 'O') {
      digitalWrite(BUZZER_PIN, LOW);
    }
  }
}
