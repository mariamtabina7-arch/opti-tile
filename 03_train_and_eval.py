from pathlib import Path
from ultralytics import YOLO

BASE_WEIGHTS = "/content/drive2/MyDrive/Ceramic_Final_Model_V2/ceramic_model_v2/weights/best.pt"
DATA_YAML = "/content/ceramic_combined_v3/data.yaml"
PROJECT_DIR = "/content/drive2/MyDrive/Ceramic_Final_Model_V2"
RUN_NAME = "ceramic_model_v3_test"


def train_and_evaluate():
    model = YOLO(BASE_WEIGHTS)
    model.train(
        data=DATA_YAML,
        epochs=50,
        imgsz=640,
        batch=16,
        optimizer="AdamW",
        patience=15,
        project=PROJECT_DIR,
        name=RUN_NAME,
        exist_ok=True,
        plots=True,
        val=True,
    )

    best_weights = Path(PROJECT_DIR) / RUN_NAME / "weights" / "best.pt"
    eval_model = YOLO(str(best_weights))
    metrics = eval_model.val(data=DATA_YAML, split="val", plots=True)

    print("=== Validation Summary ===")
    print(f"Precision (mean): {metrics.box.mp * 100:.2f}%")
    print(f"Recall (mean):    {metrics.box.mr * 100:.2f}%")
    print(f"mAP50:            {metrics.box.map50 * 100:.2f}%")
    print(f"mAP50-95:         {metrics.box.map * 100:.2f}%")
    for idx, cls_name in eval_model.names.items():
        p, r, ap50, ap = metrics.box.class_result(idx)
        print(f"Class {idx} ({cls_name}): P={p*100:.2f}%, R={r*100:.2f}%, mAP50={ap50*100:.2f}%, mAP50-95={ap*100:.2f}%")


if __name__ == "__main__":
    train_and_evaluate()
