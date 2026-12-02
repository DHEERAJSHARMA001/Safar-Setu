"""Reads JSON lines printed by the ESP32 GPS sketch over USB and posts them to the backend.

Usage (PowerShell):
    pip install pyserial requests
    $env:GPS_DEVICE_KEY="same-string-as-in-.env"
    python tools\gps_bridge.py COM3

Close the Arduino Serial Monitor first: only one program can open the COM port.
"""
import json
import os
import sys
import time

import requests
import serial

PORT = sys.argv[1] if len(sys.argv) > 1 else "COM3"
URL = os.environ.get("GPS_URL", "http://localhost:8000/api/v1/gps")
KEY = os.environ.get("GPS_DEVICE_KEY", "")
if not KEY:
    sys.exit("Set GPS_DEVICE_KEY first")

while True:
    try:
        with serial.Serial(PORT, 115200, timeout=2) as ser:
            print("Reading", PORT)
            while True:
                line = ser.readline().decode("utf-8", "ignore").strip()
                if not line.startswith("{"):
                    continue  # boot messages or noise
                try:
                    data = json.loads(line)
                except ValueError:
                    continue
                chars = data.pop("chars", None)
                try:
                    r = requests.post(
                        URL, json=data, headers={"X-Device-Key": KEY}, timeout=2
                    )
                    print(
                        r.status_code,
                        "fix" if data.get("fix") else f"no fix (chars={chars})",
                        data.get("lat"),
                        data.get("lon"),
                    )
                except requests.RequestException as e:
                    print("backend not reachable:", e)
    except serial.SerialException as e:
        print("serial problem:", e, "- retrying in 3 s")
        time.sleep(3)
