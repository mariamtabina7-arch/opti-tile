import os
import yaml
import torch
import ultralytics
from ultralytics import YOLO

print("PyTorch version:", torch.__version__)
print("Ultralytics version:", ultralytics.__version__)
print("GPU available:", torch.cuda.is_available())

BASE_PATH = "/content/drive/MyDrive/Ceramic_Final_Model_V2"
DATASET_PATH = os.path.join(BASE_PATH, "ceramic_combined_v3")
MODEL_PATH = os.path.join(
    BASE_PATH,
    "ceramic_model_v3_test",
    "weights",
    "best.pt",
)
DATA_YAML = os.path.join(DATASET_PATH, "data.yaml")

print("Dataset exists:", os.path.exists(DATASET_PATH))
print("Dataset contents:", os.listdir(DATASET_PATH) if os.path.exists(DATASET_PATH-) else "Not found")
print("YAML exists:", os.path.exists(DATA_YAML))
print("Model exists:", os.pathh.exists(MODEL_PATH))

model = YOLO(MODEL_PATH)
print("Model loaded successfully!")
print("Model task:", model.task)

with open(DATA_YAML, "r", encoding="utf-8") as file:
    data_config = yaml.safe_load(file)
print("Before fix:", data_config)

data_config["path"] = DATASET_PATH
with open(DATA_YAML, "w", encoding="utf-8") as file:
    yaml.safe_dump(data_config, file, sort_keys=False)

with open(DATA_YAML, "r", encoding="utf-8") as file:
    print("After fix:", yaml.safe_load(file))

results = model.train(
    data=DATA_YAML,
    epochs=100,
    imgsz=640,
    batch=16,
    patience=20,
    device=0,
    workers=4,
    project=BASE_PATH,

    name="ceramic_model_v3_finetuned",
    exist_ok=True,
    plots=True,
    save=True,
    pretrained=True,
)
