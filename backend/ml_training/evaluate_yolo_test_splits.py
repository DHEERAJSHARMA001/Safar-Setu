"""
Evaluates trained YOLO models strictly on their untouched test splits (video-wise partition).
Reports real metrics with zero estimation.
"""

from pathlib import Path
from ultralytics import YOLO
import json

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent

def eval_passenger_model():
    model_path = PROJECT_ROOT / "training_data" / "models" / "bus_passenger_yolo.pt"
    data_yaml = PROJECT_ROOT / "training_data" / "datasets" / "bus_passenger_counting" / "passenger_data.yaml"
    
    print("\n" + "=" * 65)
    print(" EVALUATING BUS PASSENGER YOLO ON TEST SPLIT (Smart Bus Video)")
    print("=" * 65)
    
    model = YOLO(str(model_path))
    metrics = model.val(data=str(data_yaml), split="test", project="training_data/runs/val", name="test_passenger_video_split", verbose=True)
    
    results = {
        "model": "bus_passenger_yolo.pt (YOLOv8n)",
        "split": "test (103 frames from Smart Bus Video)",
        "precision": float(metrics.box.mp),
        "recall": float(metrics.box.mr),
        "map50": float(metrics.box.map50),
        "map50_95": float(metrics.box.map),
    }
    print(f"\n[PASSENGER TEST RESULTS] P: {results['precision']:.4f}, R: {results['recall']:.4f}, mAP50: {results['map50']:.4f}, mAP50-95: {results['map50_95']:.4f}")
    return results

def eval_driver_dms_model():
    model_path = PROJECT_ROOT / "training_data" / "models" / "driver_dms_yolo.pt"
    data_yaml = PROJECT_ROOT / "training_data" / "datasets" / "driver_vigilance_dms" / "driver_dms_data.yaml"
    
    print("\n" + "=" * 65)
    print(" EVALUATING DRIVER DMS YOLO ON TEST SPLIT (candidate_driver PazzdlNtB-k & rHAkyynLGeA)")
    print("=" * 65)
    
    model = YOLO(str(model_path))
    metrics = model.val(data=str(data_yaml), split="test", project="training_data/runs/val", name="test_driver_dms_video_split", verbose=True)
    
    results = {
        "model": "driver_dms_yolo.pt (YOLOv8s)",
        "split": "test (176 frames from 2 unseen candidate driver videos)",
        "precision": float(metrics.box.mp),
        "recall": float(metrics.box.mr),
        "map50": float(metrics.box.map50),
        "map50_95": float(metrics.box.map),
    }
    print(f"\n[DRIVER DMS TEST RESULTS] P: {results['precision']:.4f}, R: {results['recall']:.4f}, mAP50: {results['map50']:.4f}, mAP50-95: {results['map50_95']:.4f}")
    return results

if __name__ == "__main__":
    p_res = eval_passenger_model()
    d_res = eval_driver_dms_model()
    
    out_file = PROJECT_ROOT / "training_data" / "yolo_test_eval_results.json"
    with open(out_file, "w", encoding="utf-8") as f:
        json.dump({"passenger": p_res, "driver_dms": d_res}, f, indent=2)
    print(f"\n[+] Saved test evaluation metrics to {out_file}")
