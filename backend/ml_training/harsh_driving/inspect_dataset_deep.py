import os
import glob
import csv
from datetime import datetime
from collections import Counter

DATA_DIR = os.path.abspath("backend/ml_training/harsh_driving/data")
files = sorted(glob.glob(os.path.join(DATA_DIR, "*.csv")))

print(f"Total CSV files (runs): {len(files)}")

run_info = []
all_event_classes = Counter()
all_harsh_events = Counter()
sampling_rates = []

for f in files:
    fname = os.path.basename(f)
    with open(f, "r", encoding="utf-8", errors="ignore") as fp:
        reader = csv.DictReader(fp)
        rows = list(reader)
    
    rc = len(rows)
    if rc == 0:
        continue
    
    # Event classes in file (0 = safe, 1 = harsh)
    event_classes = Counter(r.get("event_class", "").strip() for r in rows)
    # Harsh event types in file (e.g. sudden-acc, sudden-brake, sudden-left-turn, etc.)
    harsh_events = Counter(r.get("harsh_event", "").strip() for r in rows)
    
    for k, v in event_classes.items():
        all_event_classes[k] += v
    for k, v in harsh_events.items():
        all_harsh_events[k] += v
        
    # Calculate sampling rate
    # Timestamp format: 22-3-2023 20:32:39:320352
    sr = None
    try:
        t_first = rows[0]["timestamp"].strip()
        t_last = rows[-1]["timestamp"].strip()
        
        # parse timestamp: DD-M-YYYY HH:MM:SS:microseconds
        # replace the last colon before microseconds with a period
        def parse_ts(ts_str):
            parts = ts_str.rsplit(":", 1)
            if len(parts) == 2:
                # e.g. 22-3-2023 20:32:39 and 320352
                dt_str = parts[0] + "." + parts[1]
                return datetime.strptime(dt_str, "%d-%m-%Y %H:%M:%S.%f")
            return None

        dt0 = parse_ts(t_first)
        dt1 = parse_ts(t_last)
        if dt0 and dt1:
            duration_s = (dt1 - dt0).total_seconds()
            if duration_s > 0:
                sr = (rc - 1) / duration_s
                sampling_rates.append(sr)
    except Exception as e:
        duration_s = None

    dominant_event = harsh_events.most_common(1)[0][0] if harsh_events else "unknown"
    is_safe = ("safe" in fname.lower() or dominant_event == "0" or "safe" in dominant_event)
    
    run_info.append({
        "filename": fname,
        "rows": rc,
        "duration_s": round(duration_s, 2) if duration_s else None,
        "sampling_rate": round(sr, 1) if sr else None,
        "event_classes": dict(event_classes),
        "harsh_events": dict(harsh_events),
        "dominant_event": dominant_event
    })

print("\n--- SUMMARY OF RUNS ---")
print(f"Total runs: {len(run_info)}")
avg_sr = sum(sampling_rates) / len(sampling_rates) if sampling_rates else 0
print(f"Average sampling rate: {avg_sr:.1f} Hz (min: {min(sampling_rates):.1f}, max: {max(sampling_rates):.1f})")

print("\nRow-level Event Class counts (0 vs 1):")
for k, v in all_event_classes.items():
    print(f"  event_class '{k}': {v} rows")

print("\nRow-level Harsh Event type counts:")
for k, v in all_harsh_events.items():
    print(f"  harsh_event '{k}': {v} rows")

# Breakdown of runs by category (derived from filename and dominant_event)
run_categories = Counter()
for r in run_info:
    fn = r["filename"]
    # categorize by event type in filename
    if "safe" in fn:
        cat = "safe"
    elif "sudden-brake" in fn:
        cat = "sudden-brake"
    elif "sudden-acc" in fn:
        cat = "sudden-acc"
    elif "sudden-left-turn" in fn:
        cat = "sudden-left-turn"
    elif "sudden-right-turn" in fn:
        cat = "sudden-right-turn"
    elif "sudden-left-line-chg" in fn or "left-line" in fn:
        cat = "sudden-left-lane-change"
    elif "sudden-right-line-chg" in fn or "right-line" in fn:
        cat = "sudden-right-lane-change"
    else:
        cat = "other"
    run_categories[cat] += 1

print("\nRun-level categories count:")
for cat, cnt in run_categories.most_common():
    print(f"  {cat}: {cnt} runs")
