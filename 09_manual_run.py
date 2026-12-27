import sys
from pathlib import Path
import cv2
import numpy as np
import requests
from ultralytics import YOLO

PHONE_URL = "http://192.168.8.157:8080/shot.jpg"
MODEL_PATH = "best.pt"
CONF_THRESHOLD = 0.25
OUTPUT_DIR = Path("output_results")
VALID_EXTS = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}


def inspect_single_image(model: YOLO, frame: np.ndarray, save_name: str):
    result = model.predict(source=frame, conf=CONF_THRESHOLD, verbose=False)[0]
    annotated = result.plot()
    out_path = OUTPUT_DIR / save_name
    cv2.imwrite(str(out_path), annotated)

    boxes = result.boxes
    if boxes is not None and len(boxes) > 0:
        best_idx = int(boxes.conf.argmax())
        defect_type = model.names[int(boxes.cls[best_idx])]
        conf_pct = float(boxes.conf[best_idx]) * 100.0
        print(f"{save_name} -> Defective | {defect_type} | {conf_pct:.1f}% | boxes={len(boxes)}")
    else:
        print(f"{save_name} -> Good | 0.0%| boxes=0")


def main():
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    model = YOLO(MODEL_PATH)

    if len(sys.argv) > 1:
        target = Path(sys.argv[1])
        if target.is_dir():
            for img_path in sorted(target.iterdir()):
                if img_path.suffix.lower() in VALID_EXTS:
                    img = cv2.imread(str(img_path))
                    if img is not None:
                        inspect_single_image(model, img, f"manual_{img_path.name}")
            return
        img = cv2.imread(str(target))
        if img is None:
            raise FileNotFoundError(f"Could not read image: {target}")
        inspect_single_image(model, img, f"manual_{target.name}")
        return

    input("Press Enter to capture a frame from IP Webcam...")
    resp = requests.get(PHONE_URL,  timeout=5)
    resp.raise_for_status()
    frame = cv2.imdecode(np.frombuffer(resp.content, dtype=np.uint8), cv2.IMREAD_COLOR)
    if frame is None:
        raise RuntimeError("Failed to decode camera frame")
    inspect_single_image(model, frame, "manual_capture.jpg")


if __name__ == "__main__":
    main()
