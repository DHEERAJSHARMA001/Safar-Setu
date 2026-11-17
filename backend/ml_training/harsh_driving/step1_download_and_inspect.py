import os
import glob
import json
import csv
from dotenv import load_dotenv

load_dotenv()
os.environ["KAGGLE_API_TOKEN"] = os.environ.get("KAGGLE_API_KEY", "")
os.environ["KAGGLE_KEY"] = os.environ.get("KAGGLE_API_KEY", "")

from kaggle.api.kaggle_api_extended import KaggleApi

DATASET_REF = "saboorahmad47/harsh-driving-dataset"
OUTPUT_DIR = os.path.abspath("backend/ml_training/harsh_driving/data")
META_DIR = os.path.abspath("backend/ml_training/harsh_driving/meta")

os.makedirs(OUTPUT_DIR, exist_ok=True)
os.makedirs(META_DIR, exist_ok=True)

print("Authenticating with Kaggle API...")
api = KaggleApi()
api.authenticate()

print(f"Downloading {DATASET_REF} to {OUTPUT_DIR}...")
api.dataset_download_files(DATASET_REF, path=OUTPUT_DIR, unzip=True)
print("Download and unzip complete.")

try:
    api.dataset_metadata(DATASET_REF, path=META_DIR)
    print("Metadata downloaded.")
except Exception as e:
    print(f"Metadata download notice: {e}")

# Read metadata and license
meta_file = os.path.join(META_DIR, "dataset-metadata.json")
licence_text = "Not found"
description = ""
if os.path.exists(meta_file):
    with open(meta_file, "r", encoding="utf-8") as f:
        meta_json = json.load(f)
    info = meta_json.get("info", {})
    licence_info = info.get("licenses", [])
    description = info.get("description", "")
    licence_text = f"Licenses: {licence_info}\nDescription License notes:\n{description}"
    print("\n--- DATASET LICENCE & METADATA ---")
    print("Licenses field:", licence_info)
    print("Description:", description)

# Check for any LICENSE or README file in the downloaded data
license_files = glob.glob(os.path.join(OUTPUT_DIR, "*LICENSE*")) + glob.glob(os.path.join(OUTPUT_DIR, "*README*"))
for lf in license_files:
    print(f"\nFound local doc file: {lf}")
    with open(lf, "r", encoding="utf-8", errors="ignore") as f:
        print(f.read())

# List all CSV files (runs)
csv_files = glob.glob(os.path.join(OUTPUT_DIR, "*.csv")) + glob.glob(os.path.join(OUTPUT_DIR, "**/*.csv"), recursive=True)
print(f"\nTotal CSV runs found: {len(csv_files)}")

columns_per_file = {}
row_counts = {}
sample_rates = []
run_classes = {}
row_classes = {}

for cf in csv_files:
    fname = os.path.basename(cf)
    with open(cf, "r", encoding="utf-8", errors="ignore") as f:
        reader = csv.reader(f)
        header = next(reader, None)
        if not header:
            continue
        columns_per_file[fname] = header
        rows = list(reader)
        row_counts[fname] = len(rows)

        # Inspect class / label column if present
        # In HDDS, label might be in a column or in the filename
        # Let's inspect rows
        time_col_idx = None
        for idx, col in enumerate(header):
            col_l = col.lower().strip()
            if "time" in col_l or "timestamp" in col_l or "t" == col_l:
                time_col_idx = idx
                break

        if time_col_idx is not None and len(rows) > 1:
            try:
                t0 = float(rows[0][time_col_idx])
                t1 = float(rows[-1][time_col_idx])
                dt = (t1 - t0)
                if dt > 0:
                    sr = (len(rows) - 1) / dt
                    sample_rates.append(sr)
            except Exception:
                pass

print(f"\nUnique column configurations ({len(set(tuple(c) for c in columns_per_file.values()))}):")
for c in set(tuple(c) for c in columns_per_file.values()):
    print("  Columns:", c)

print("\nFiles list:")
for cf in sorted(csv_files):
    fname = os.path.basename(cf)
    cols = columns_per_file.get(fname, [])
    rc = row_counts.get(fname, 0)
    print(f"  {fname} (rows: {rc}, cols: {len(cols)})")

summary = {
    "dataset": DATASET_REF,
    "total_csv_files": len(csv_files),
    "sample_files": [os.path.basename(f) for f in sorted(csv_files)[:10]],
    "columns_sample": list(columns_per_file.values())[0] if columns_per_file else [],
    "row_counts": row_counts,
    "licence_info": licence_text
}

with open("backend/ml_training/harsh_driving/step1_summary.json", "w", encoding="utf-8") as f:
    json.dump(summary, f, indent=2)

print("\nStep 1 initial inspection complete.")
