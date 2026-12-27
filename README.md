# Opti-Tile

Automated ceramic tile surface defect inspection using **YOLOv8** (`edge-chipping`, `hole`, `line`), Arduino (`IR` sensor + buzzer), Raspberry Pi, and Supabase logging.

## Repository Files
- `02_data.yaml`: Dataset paths and class order (`0: edge-chipping`, `1: hole`, `2: line`).
- `05_arduino_ir_buzzer.ino`: Arduino sketch for IR trigger detection and buzzer alert (`9600 baud`).
- `08_run.py`: Main Raspberry Pi inspection cycle, power/energy calculation (`5.0 V`), CSV logging, and Supabase upload.
- `09_manual_run.py`: Manual test script for local images or a single IP Webcam frame.
- `best.pt`: Trained YOLOv8 model weights.
- `colab_finetune_v3.py`: Colab YOLOv8 fine-tuning script (`epochs=100`, `imgsz=640`, `batch=16`, `patience=20`).
- `dashboard/`: React + Vite real-time monitoring dashboard connected to Supabase.

## Environment Variables (for `08_run.py`)
```bash
export SUPABASE_URL="your_supabase_project_url"
export SUPABASE_KEY="your_supabase_key"
python3 08_run.py
```

## Dataset, Training Runs & Results
- Google Drive folder (`Ceramic_Final_Model_V2`, including `ceramic_combined_v2`, `ceramic_combined_v3`, `ceramic_model_v2`, `ceramic_model_v3_test`, and `V3_Test_Results`): https://google.com
