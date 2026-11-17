"""
Parity Verification Script between backend/crypto_chain.py and frontend/src/services/cryptoChain.js.
Hashes 3 sample records with both algorithms and asserts exact character-for-character equality.
"""

import sys
import os
import json
import subprocess

# Ensure repo root is in python path
REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, os.path.join(REPO_ROOT, "backend"))

from crypto_chain import canonicalize_payload, compute_record_hash, GENESIS_HASH

SAMPLE_RECORDS = [
    {
        "name": "Sample 1: Genesis Shift Start Record (seq 1)",
        "prevHash": GENESIS_HASH,
        "record": {
            "seq": 1,
            "timestamp": 1731694200000,
            "speed": 0,
            "safeSpeed": 40,
            "event": "Trip Started (Shift Initiated)",
            "source": "Vehicle Telematics (IMU)",
            "isSimulated": False,
        },
    },
    {
        "name": "Sample 2: Normal Corridor Cruising Record (seq 2)",
        "prevHash": "3c01b261b19f81722e84e2bf7a7dcf457bd676f98c9906b8cb5a19aea0535d22",
        "record": {
            "seq": 2,
            "timestamp": 1731696600000,
            "speed": 42,
            "safeSpeed": 45,
            "event": "Corridor Cruising (Normal)",
            "source": "Vehicle Telematics (IMU)",
            "isSimulated": False,
        },
    },
    {
        "name": "Sample 3: Curve Overspeed Telemetry Record (seq 3)",
        "prevHash": "4a8c9e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d",
        "record": {
            "seq": 3,
            "timestamp": 1731698400000,
            "speed": 48,
            "safeSpeed": 33,
            "event": "Overspeed on curve (Simulated)",
            "source": "Speed telemetry (simulated)",
            "isSimulated": True,
        },
    },
]

def main():
    print("=" * 80)
    print("CRYPTOGRAPHIC HASH-CHAIN PARITY AUDIT: Python (backend) vs JS (frontend)")
    print("=" * 80)

    # 1. Compute Python hashes
    py_results = []
    for s in SAMPLE_RECORDS:
        canon = canonicalize_payload(s["record"])
        h = compute_record_hash(s["prevHash"], s["record"])
        py_results.append({
            "name": s["name"],
            "canon": canon,
            "hash": h,
            "prevHash": s["prevHash"],
            "record": s["record"],
        })

    # 2. Invoke Node script to compute JS hashes via frontend/src/services/cryptoChain.js
    js_module_path = "file:///" + os.path.join(REPO_ROOT, "frontend/src/services/cryptoChain.js").replace('\\', '/').lstrip('/')
    node_eval_script = f"""
    import('{js_module_path}').then((m) => {{
        const samples = {json.dumps(SAMPLE_RECORDS)};
        const results = samples.map((s) => {{
            const canon = m.canonicalizePayload(s.record);
            const hash = m.computeRecordHash(s.prevHash, s.record);
            return {{ name: s.name, canon, hash }};
        }});
        console.log(JSON.stringify(results));
    }}).catch((err) => {{
        console.error(err);
        process.exit(1);
    }});
    """

    res = subprocess.run(
        ["node", "-e", node_eval_script],
        capture_output=True,
        text=True,
        cwd=REPO_ROOT,
    )

    if res.returncode != 0:
        print("ERROR running node parity helper:")
        print(res.stderr)
        sys.exit(1)

    js_results = json.loads(res.stdout.strip())

    all_matched = True
    for i, (py, js) in enumerate(zip(py_results, js_results)):
        match = (py["hash"] == js["hash"]) and (py["canon"] == js["canon"])
        if not match:
            all_matched = False

        print(f"\n--- {py['name']} ---")
        print(f"  PrevHash:       {py['prevHash']}")
        print(f"  Python Preimage: {py['prevHash']}{py['canon']}")
        print(f"  JS Preimage:     {py['prevHash']}{js['canon']}")
        print(f"  Python Hash:     {py['hash']}")
        print(f"  JS Hash:         {js['hash']}")
        print(f"  Parity Match:    {'MATCH (100% IDENTICAL)' if match else 'FAIL'}")

    print("\n" + "=" * 80)
    if all_matched:
        print("FINAL RESULT: ALL 3 SAMPLES PRODUCED EXACT IDENTICAL SHA-256 HASHES.")
    else:
        print("FINAL RESULT: DISCREPANCY DETECTED.")
    print("=" * 80)

if __name__ == "__main__":
    main()
