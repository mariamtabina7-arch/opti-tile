import csv
import glob
import os
import time
from pathlib import Path
import cv2
import numpy as np
import requests
import serial
from ultralytics import YOLO

PHONE_URL = "http://192.168.8.157:8080/shot.jpg"
MODEL_PATH = "best.pt"
CONF_THRESHOLD = 0.25
STABILIZE_SECONDS = 2.0

SUPABASE_URL = os.environ["SUPABASE_URL"]
SUPABASE_KEY = os.environ["SUPABASE_KEY"]
TABLE_NAME = "Opti-tile"
BUCKET_NAME = "tile-image"

VOLTAGE_V = 5.0
INCLUDE_FAN = True
CURRENT_A = 1.254 if INCLUDE_FAN else 1.104
POWER_W = VOLTAGE_V * CURRENT_A

CSV_FILE = Path("inspection_timings.csv")
CAPTURED_DIR = Path("captured_tiles")
OUTPUT_DIR = Path("output_results")


def open_arduino_serial(baudrate=9600):
    ports = sorted(glob.glob("/dev/ttyUSB*") + glob.glob("/dev/ttyACM*"))
    if not ports:
        raise RuntimeError("No Arduino serial port found")
    conn = serial.Serial(ports[0], baudrate=baudrate, timeout=0.5)
    time.sleep(2.0)
    conn.reset_input_buffer()
    return conn


def capture_frame(url=PHONE_URL):
    resp = requests.get(url, timeout=(3, 5))
    resp.raise_for_status()
    arr = np.frombuffer(resp.content, dtype=np.uint8)
    frame = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if frame is None:
        raise RuntimeError("Failed to decode JPEG frame")
    return frame


def classify_tile(model, frame):
    res = model.predict(source=frame, conf=CONF_THRESHOLD, verbose=False)[0]
    boxes = res.boxes
    if boxes is not None and len(boxes) > 0:
        idx = int(boxes.conf.argmax())
        defect = model.names[int(boxes.cls[idx])]
        conf = float(boxes.conf[idx]) * 100.0
        return "Defective", defect, conf, res.plot()
    return "Good", "none", 0.0, frame


def upload_to_supabase(status, defect, conf, annotated):
    headers = {"apikey": SUPABASE_KEY, "Authorization": f"Bearer {SUPABASE_KEY}"}
    image_url = "EMPTY"
    if status == "Defective":
        fname = f"defect_{int(time.time() * 1000)}.jpg"
        ok, buf = cv2.imencode(".jpg", annotated)
        if ok:
            up = requests.post(
                f"{SUPABASE_URL}/storage/v1/object/{BUCKET_NAME}/{fname}",
                headers={**headers, "Content-Type": "image/jpeg"},
                data=buf.tobytes(),
                timeout=(4, 10),
            )
            if up.status_code in (200, 201):
                image_url = f"{SUPABASE_URL}/storage/v1/object/public/{BUCKET_NAME}/{fname}"
    row = {
        "status": status,
        "defect_type": defect,
        "confidence": round(conf, 1),
        "image_url": image_url,
    }
    db = requests.post(
        f"{SUPABASE_URL}/rest/v1/{TABLE_NAME}",
        headers={**headers, "Content-Type": "application/json", "Prefer": "return=minimal"},
        json=row,
        timeout=(4, 10),
    )
    return db.status_code in (200, 201), db.status_code


def append_csv(trial, status, defect, conf, tw, tc, ta, tb, tcl, tt, ej, up):
    new_file = not CSV_FILE.exists()
    with open(CSV_FILE, "a", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        if new_file:
            w.writerow(["print_row", "status", "defect_type", "conf_pct", "wait_s", "cap_s", "ai_s", "buz_s", "cloud_s", "total_s", "energy_j", "uploaded"])
        w.writerow([trial, status, defect, round(conf, 1), round(tw, 3), round(tc, 3), round(ta, 4), round(tb, 6), round(tcl, 3), round(tt, 3), round(ej, 2), up])


def main():
    CAPTURED_DIR.mkdir(parents=True, exist_ok=True)
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    model = YOLO(MODEL_PATH)
    arduino = open_arduino_serial(9600)
    print("System Ready!")
    trial = 0
    try:
        while True:
            if arduino.readline().decode("utf-8", errors="ignore").strip() != "DETECTED":
                continue
            trial += 1
            t0 = time.perf_counter()
            time.sleep(STABILIZE_SECONDS)
            tw = time.perf_counter() - t0
            t1 = time.perf_counter()
            frame = capture_frame()
            tc = time.perf_counter() - t1
            cv2.imwrite(str(CAPTURED_DIR / f"tile_{trial}_{int(time.time() * 1000)}.jpg"), frame)
            t2 = time.perf_counter()
            status, defect, conf, annotated = classify_tile(model, frame)
            ta = time.perf_counter() - t2
            t3 = time.perf_counter()
            if status == "Defective":
                arduino.write(b"B")
            tb = time.perf_counter() - t3
            t4 = time.perf_counter()
            up, code = upload_to_supabase(status, defect, conf, annotated)
            tcl = time.perf_counter() - t4
            tt = tw + tc + ta + tb + tcl
            ej = POWER_W * tt
            append_csv(trial, status, defect, conf, tw, tc, ta, tb, tcl, tt, ej, up)
            print(f"Trial #{trial} | {status} ({defect}, {conf:.1f}%) | Total: {tt:.2f}s | Energy: {ej:.2f} J | Cloud: {up} ({code})")
            arduino.reset_input_buffer()
    except KeyboardInterrupt:
        print("Stopped.")
    finally:
        if arduino and arduino.is_open:
            arduino.close()


if __name__ == "__main__":
    main()
