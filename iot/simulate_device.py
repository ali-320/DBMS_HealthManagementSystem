"""Simulate an IoT patient monitor that sends ECG + SpO2 packets to the PMS.

Usage (from the project root):
    python iot/simulate_device.py --patient-id 1 --device-id ECG-001 --register --count 10

The script uses only the Python standard library.
Packet format matches POST /api/ingest.
"""

import argparse
import json
import math
import random
import time
import urllib.error
import urllib.request

SAMPLE_RATE_HZ = 250
WINDOW_POINTS = 48  # decimated waveform window sent by the device


def build_ecg_window(heart_rate_bpm, abnormal=False, rng=None):
    """Return 48 decimated ECG voltage samples (mV).

    A simple synthetic P-QRS-T shape is drawn, with noise added.
    """
    rng = rng or random.Random()
    rr_seconds = 60.0 / max(heart_rate_bpm, 20.0)
    # Duration represented by the 48-point window (keep it near one beat for easy viewing).
    window_seconds = max(0.25, min(rr_seconds, 0.8))
    samples = []
    for i in range(WINDOW_POINTS):
        t = (i / (WINDOW_POINTS - 1)) * window_seconds
        phase = t % rr_seconds
        # P wave, QRS complex, T wave (rough shape).
        value = 0.0
        value += 0.08 * math.exp(-(((phase - 0.10) / 0.025) ** 2))
        value -= 0.10 * math.exp(-(((phase - 0.17) / 0.008) ** 2))
        value += 1.10 * math.exp(-(((phase - 0.20) / 0.010) ** 2))
        value -= 0.20 * math.exp(-(((phase - 0.23) / 0.012) ** 2))
        value += 0.20 * math.exp(-(((phase - 0.38) / 0.040) ** 2))
        value += rng.gauss(0, 0.015)
        if abnormal:
            value += 0.15 * math.sin(2 * math.pi * 5 * t)
        samples.append(round(value, 4))
    return samples


def build_packet(device_id, patient_id, rng, abnormal=False):
    if abnormal:
        heart_rate = rng.choice([35, 175])
        spo2 = rng.choice([84, 88])
        rhythm = "Arrhythmia"
        leads_off = rng.random() < 0.4
        finger = rng.random() > 0.25
        sqi = rng.randint(35, 58)
    else:
        heart_rate = rng.randint(62, 98)
        spo2 = rng.randint(95, 99)
        rhythm = "Normal Sinus Rhythm"
        leads_off = False
        finger = True
        sqi = rng.randint(85, 99)

    rr_ms = round(60000.0 / heart_rate, 1)
    packet = {
        "device_id": device_id,
        "patient_id": patient_id,
        "recorded_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "heart_rate_bpm": heart_rate,
        "rr_interval_ms": rr_ms,
        "rhythm_class": rhythm,
        "signal_quality_index": sqi,
        "leads_off": leads_off,
        "spo2": spo2,
        "pulse_rate_bpm": max(30, heart_rate + rng.randint(-2, 2)),
        "perfusion_index": round(rng.uniform(0.2, 1.5) if abnormal else rng.uniform(1.2, 4.5), 2),
        "finger_detected": finger,
        "ecg": {
            "sample_rate_hz": SAMPLE_RATE_HZ,
            "unit": "mV",
            "samples": build_ecg_window(heart_rate, abnormal=abnormal, rng=rng),
        },
    }
    return packet


def post_json(url, payload):
    data = json.dumps(payload).encode("utf-8")
    request = urllib.request.Request(
        url,
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            return response.status, json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as error:
        body = error.read().decode("utf-8", errors="replace")
        return error.code, {"error": body}
    except urllib.error.URLError as error:
        return 0, {"error": f"Cannot reach {url}: {error.reason}"}


def main():
    parser = argparse.ArgumentParser(description="Simulate an IoT monitor sending ECG/SpO2 data to the PMS.")
    parser.add_argument("--url", default="http://localhost:3000", help="Base URL of the Next.js app")
    parser.add_argument("--device-id", default="ECG-001", help="Device ID (must be registered or use --register)")
    parser.add_argument("--device-name", default="Simulated Bedside Monitor")
    parser.add_argument("--patient-id", type=int, help="Patient ID to send data for")
    parser.add_argument("--register", action="store_true", help="Register the device and assign it to the patient first")
    parser.add_argument("--count", type=int, default=0, help="Number of packets to send (0 = run until stopped)")
    parser.add_argument("--interval", type=float, default=1.0, help="Seconds between packets")
    parser.add_argument("--abnormal", action="store_true", help="Send abnormal values so alerts fire")
    args = parser.parse_args()

    if args.register:
        status, body = post_json(
            f"{args.url}/api/devices",
            {
                "device_id": args.device_id,
                "device_name": args.device_name,
                "patient_id": args.patient_id,
            },
        )
        print(f"Register device -> HTTP {status}: {body}")
        if status not in (200, 201):
            return

    rng = random.Random()
    sent = 0
    while args.count == 0 or sent < args.count:
        packet = build_packet(args.device_id, args.patient_id, rng, abnormal=args.abnormal)
        status, body = post_json(f"{args.url}/api/ingest", packet)
        print(
            f"[{sent + 1}] HTTP {status} HR={packet['heart_rate_bpm']} SpO2={packet['spo2']} "
            f"rhythm={packet['rhythm_class']} -> {body}"
        )
        sent += 1
        if args.count == 0 or sent < args.count:
            time.sleep(args.interval)


if __name__ == "__main__":
    main()
