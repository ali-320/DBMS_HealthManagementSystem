"""Simulate the ESP32-S3 edge monitor from patient-tracker.

The script sends the same JSON packet as the firmware in
patient-tracker/remote-patient-management-system/firmware/esp32_gateway_client.

Usage (from the project root):
    python iot/simulate_device.py --count 10
    python iot/simulate_device.py --abnormal --count 5

Defaults match the firmware: device_id = "ESP32S3-BED-04",
patient_id = "PATIENT-8812". The script uses only the Python standard library.
"""

import argparse
import json
import math
import random
import time
import urllib.error
import urllib.request

ENDPOINT_PATH = "/api/v1/telemetry/request"
WINDOW_POINTS = 48  # ECG_WINDOW_LEN in the firmware (12-bit ADC, baseline 2048)
TASK_TYPES = ["ECG_ANALYSIS", "PULSE_SPO2_PROCESS", "VITALS_FUSION"]


def build_adc_window(heart_rate_bpm, abnormal=False, rng=None):
    """Return 48 decimated 12-bit ADC samples (0..4095) like the firmware."""
    rng = rng or random.Random()
    rr_samples = 62.5 * 60.0 / max(heart_rate_bpm, 20.0)  # 62.5 Hz after /4 decimation
    phase0 = rng.uniform(0.0, rr_samples)
    samples = []
    for i in range(WINDOW_POINTS):
        t = (phase0 + i) % rr_samples
        fraction = t / rr_samples
        value = 2048.0
        if 0.12 <= fraction <= 0.20:  # P wave
            value += 90.0 * math.sin((fraction - 0.12) / 0.08 * math.pi)
        elif 0.22 <= fraction <= 0.24:  # Q wave
            value -= 140.0 * math.sin((fraction - 0.22) / 0.02 * math.pi)
        elif 0.24 < fraction <= 0.28:  # R peak
            value += 950.0 * math.sin((fraction - 0.24) / 0.04 * math.pi)
        elif 0.28 < fraction <= 0.32:  # S wave
            value -= 180.0 * math.sin((fraction - 0.28) / 0.04 * math.pi)
        elif 0.40 <= fraction <= 0.55:  # T wave
            value += 160.0 * math.sin((fraction - 0.40) / 0.15 * math.pi)
        value += rng.gauss(0, 12)
        if abnormal:
            value += 60.0 * math.sin(2 * math.pi * 5 * (i / 62.5))
        samples.append(int(max(0, min(4095, value))))
    return samples


def build_packet(device_id, patient_id, seq, rng, abnormal=False):
    if abnormal:
        heart_rate = rng.choice([38, 132, 165])
        spo2 = rng.choice([84.0, 89.0])
        leads_off = rng.random() < 0.35
        finger = rng.random() > 0.2
    else:
        heart_rate = rng.randint(62, 96)
        spo2 = round(rng.uniform(95.2, 99.2), 1)
        leads_off = False
        finger = True

    rr_ms = round(60000.0 / heart_rate, 1)
    wave = build_adc_window(heart_rate, abnormal=abnormal, rng=rng)
    if finger:
        pulse = round(max(30.0, heart_rate + rng.uniform(-2.0, 2.0)), 1)
        pi = round(rng.uniform(0.2, 1.4) if abnormal else rng.uniform(1.2, 3.5), 2)
    else:
        pulse = 0.0
        pi = 0.0
        spo2 = 0.0

    task_type = TASK_TYPES[(seq - 1) % len(TASK_TYPES)]
    if task_type == "PULSE_SPO2_PROCESS":
        compute_units, mem_mb = 30.0, 32
    elif task_type == "VITALS_FUSION":
        compute_units, mem_mb = 60.0, 64
    else:
        compute_units, mem_mb = 50.0, 32

    return {
        "request_id": f"REQ-{seq}",
        "device_id": device_id,
        "patient_id": patient_id,
        "timestamp_ms": int(time.time() * 1000) % 10000000,
        "task_type": task_type,
        "t_device_ms": round(rng.uniform(3.8, 5.2), 2),
        "buffered_count": 0,
        "measurements": {
            "ecg_raw_adc": wave[-1],
            "ecg_rr_interval_ms": rr_ms,
            "instant_bpm": float(heart_rate),
            "r_peak_detected": True,
            "leads_off_detected": leads_off,
            "max30102_online": True,
            "finger_detected": finger,
            "ir_raw": 84500,
            "pulse_bpm": pulse,
            "spo2_percent": spo2,
            "perfusion_index": pi,
            "ecg_sample_window": wave,
        },
        "qos_requirements": {
            "max_acceptable_delay_ms": 200,
            "required_memory_mb": mem_mb,
            "compute_units": compute_units,
        },
    }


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
    parser = argparse.ArgumentParser(description="Simulate the ESP32-S3 monitor sending packets to the PMS.")
    parser.add_argument("--url", default="http://localhost:3000", help="Base URL of the Next.js app")
    parser.add_argument("--device-id", default="ESP32S3-BED-04", help="Device ID sent by the firmware")
    parser.add_argument("--patient-id", default="PATIENT-8812", help="Patient ID sent by the firmware")
    parser.add_argument("--count", type=int, default=0, help="Number of packets to send (0 = run until stopped)")
    parser.add_argument("--interval", type=float, default=0.5, help="Seconds between packets (firmware sends at 2 Hz)")
    parser.add_argument("--abnormal", action="store_true", help="Send abnormal values so alerts fire")
    args = parser.parse_args()

    rng = random.Random()
    sent = 0
    while args.count == 0 or sent < args.count:
        sent += 1
        packet = build_packet(args.device_id, args.patient_id, sent, rng, abnormal=args.abnormal)
        status, body = post_json(f"{args.url}{ENDPOINT_PATH}", packet)
        m = packet["measurements"]
        print(
            f"[{sent}] HTTP {status} ECG_HR={m['instant_bpm']} SpO2={m['spo2_percent']} "
            f"pulse={m['pulse_bpm']} leads_off={m['leads_off_detected']} finger={m['finger_detected']} -> {body}"
        )
        if args.count == 0 or sent < args.count:
            time.sleep(args.interval)


if __name__ == "__main__":
    main()
