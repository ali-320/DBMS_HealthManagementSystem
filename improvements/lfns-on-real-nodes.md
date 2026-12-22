# Moving LFNS from Simulated Fog Nodes to Real Dashboard Nodes

Status: proposal only. No code is changed.

Scope: `patient-tracker/remote-patient-management-system` (firmware, gateway, LFNS engine) and `FrontEnd/my-app` (doctor UI).

---

## 1. Current state (facts from the code)

| Part | Where it runs | What it does now |
|---|---|---|
| ESP32-S3 firmware | `firmware/esp32_gateway_client/esp32_gateway_client.ino` | Samples the sensors. Sends one JSON packet every 500 ms to `GATEWAY_ENDPOINT`. Reads `doctor_endpoint` from the gateway ACK, saves it in flash (`pms-link/doctor_ep`), and sends the same packet to that URL. |
| Gateway + admin dashboard | Admin laptop, `gateway_server.py` + `core/fog_runtime.py` | Receives the packet. Runs LFNS. Runs the clinical label rules. Logs records. Serves the admin web page. Saves the doctor host and port. |
| LFNS engine | Admin laptop, `core/lfns_engine.py` | Filters nodes, computes `T_network + T_queue + T_processing`, picks the lowest value, breaks ties with communication cost, adds the task time to the chosen node queue. |
| "Fog nodes" F1 to F4 | Admin laptop, `LiveFogClusterRuntime._build_base_nodes()` | Four nodes created in memory with fixed values. Network time is simulated with `random.uniform(-0.8, 0.8)`. Queue drain is wall clock. The RTT moving average updates only in the `normal` scenario. |
| Doctor UI | Second laptop, `FrontEnd/my-app` | Receives the same packet at `POST /api/v1/telemetry/request` and calls `storeTelemetryPacket()` in `src/lib/ingest.ts`. Runs `analyzeVitals()` and `assessReading()`. Saves to `data/pms.json`. Shows the data. |

There is one unused hook: `POST /api/v1/nodes/heartbeat` already exists in `gateway_server.py`, but `update_node_heartbeat()` rejects every `node_id` that is not already in `self.nodes` (the four fake nodes). It also trusts all values it receives.

---

## 2. Why LFNS is not implemented on the ESP32 now

LFNS is a **cluster scheduler**, not an edge task. The docs also place the ESP32 in the edge tier (`ARCHITECTURE.md`, section 1). It is not on the board for these reasons:

1. **The board has only one node.** LFNS needs a list of nodes with live status, memory, queue, and RTT. The ESP32 knows only two URLs: the gateway and the doctor UI. It cannot compare fog nodes that belong to other patients and beds.
2. **No resource to run it.** The board has 512 KB SRAM (the firmware uses three FreeRTOS tasks with 4 KB, 4 KB, and 8 KB stacks). LFNS is Python on the laptop. A port would need a node registry, timers, and an HTTP client pool.
3. **No room for feedback data.** The firmware fills `task_type` and `qos_requirements` itself and never gets timing data back from the gateway. The ACK has `t_resp_ms`, `node`, and timings, but the firmware ignores them except for `doctor_endpoint`. There is no EMA, no node state, and no clock sync.
4. **Blocking HTTP breaks the 2 Hz loop.** `TaskWiFiTransmission` sends to endpoints one after the other. `sendHttpPayload()` uses a 1.5 s connect timeout and a 2 s response timeout. One dead receiver can stall a cycle for seconds. The ring buffer holds only 24 packets (12 s). Adding more endpoints or scheduling on the board makes this worse.
5. **Wireless timing is not stable on one radio.** All traffic shares one Wi-Fi interface and one task. Measuring node latency from the ESP32 would also measure its own queue and contention.
6. **Trust and identity are missing.** There is no login and no token anywhere. The ESP32 would have to verify node heartbeats to avoid being steered to a fake node.
7. **The gateway must hold the comparison baselines.** Each request also runs Nearest-Node and Round-Robin on a copy of the same state. That state belongs to the gateway, not the board.

The two dashboards receive packets, but they are **not fog nodes** today: neither has a task endpoint, a result endpoint, a heartbeat, or queue reporting. The doctor UI does the clinical labels for display, but the gateway does the same labels itself (`_execute_clinical_analysis`), so node selection has no effect on the work.

---

## 3. Target design: two laptops as real fog nodes

```
ESP32-S3 ──POST /api/v1/telemetry/request──► Admin laptop (gateway = control plane)
                                                │  LFNS picks a node from the registry
                                                ▼
                                   ┌──────────────────────────────┐
                                   │ F_admin (local, admin laptop)│
                                   │ F_doctor (doctor laptop)     │
                                   └──────────────────────────────┘
                                                │  POST task, wait for result (<= 800 ms)
                                                ▼
                                   Gateway stores the result, returns ACK
                                                │
                                                └─► Display copy → doctor UI
                                                    (same ingest path, no second compute)
```

- **Admin laptop:** gateway, admin display, and local node `F_admin`. Its task runs in the same Python process; network time is loopback (about 0 to 1 ms).
- **Doctor laptop:** fog node `F_doctor` plus the doctor UI. The new `/api/fog/*` routes run on the same Next.js server as the UI.
- **ESP32:** talks only to the gateway. It does not pick nodes. This is the recommended split and needs almost no firmware change.

### Why this shape works

- The gateway measures real RTT from its own HTTP calls to each node. The value is real for the link the task will use.
- Each node reports its own queue and capacity in a heartbeat. LFNS stops using `random.uniform`.
- The gateway remains the only component with the node registry and the baseline copies. The ESP32 stays small and keeps its 2 Hz loop.
- The doctor UI always sees the packet as a display copy, even when another node did the compute.

### New messages

**Heartbeat (node to gateway, every 1 s, push or pull):**

```json
{
  "node_id": "F_doctor",
  "node_name": "Doctor Laptop",
  "status": "CONNECTED",
  "health_token": "<shared secret>",
  "supported_tasks": ["ECG_ANALYSIS", "PULSE_SPO2_PROCESS", "VITALS_FUSION"],
  "specs": {
    "total_memory_mb": 8192,
    "available_memory_mb": 4096,
    "compute_capacity_units_per_ms": 4.2,
    "communication_cost_score": 1.0
  },
  "current_state": {
    "queue_length": 0,
    "estimated_queue_wait_ms": 0.0
  },
  "timestamp_ms": 1731580800100
}
```

`compute_capacity_units_per_ms` is measured by the node: run a warmup task, divide `compute_units` by the time in ms, then smooth with a moving average. Use the same real value on both laptops so the comparison is fair.

**Task (gateway to node, one request per packet):**

```json
{
  "task_id": "REQ-1042",
  "task_type": "VITALS_FUSION",
  "payload_size_bytes": 640,
  "required_memory_mb": 64,
  "compute_units": 60.0,
  "deadline_ms": 800,
  "measurements": { "...the packet measurements..." },
  "packet": { "...the full original ESP32 packet..." }
}
```

**Result (node to gateway):**

```json
{
  "task_id": "REQ-1042",
  "node_id": "F_doctor",
  "status": "OK",
  "t_queue_ms": 0.0,
  "t_processing_ms": 14.2,
  "analysis": {
    "rhythm_classification": "NORMAL_SINUS_RHYTHM",
    "spo2_status": "NORMAL_OXYGENATION",
    "fused_hr_bpm": 74.6
  }
}
```

### How LFNS gets real numbers

| LFNS term | Real source |
|---|---|
| Eligibility | Registry entry: heartbeat age <= 3 s, `CONNECTED`, authorized, supported task, free memory >= required memory. |
| `T_network` | Gateway times a small HTTP request (heartbeat GET or task dispatch round trip). One-way delay is about half the round trip. Smooth with EMA 0.7 old + 0.3 new, on every result, not only in `normal` mode. |
| `T_queue` | From the latest heartbeat (`estimated_queue_wait_ms`), plus tasks already dispatched by the gateway and not yet finished. |
| `T_processing` | `compute_units / compute_capacity_units_per_ms` from the heartbeat. Check it against the measured `t_processing_ms` when the result returns. |
| Tie-break | `communication_cost_score` from the heartbeat (admin laptop 1.0, doctor laptop 1.2, for example). |
| Workload update | Gateway adds the task time to its own in-flight list; the node queue is re-read on the next heartbeat. No wall-clock drain of remote nodes. |

### Display copy and duplicate writes

Today the ESP32 mirrors every packet to the doctor UI **and** the gateway forwards the finished result. If the doctor UI is also a fog node, it would store the packet twice.

Pick one rule and enforce it in code:

- **Recommended:** the gateway sends a display copy of the finished packet to `POST /api/v1/telemetry/request` on the doctor UI after the chosen node returns. The handler stores it and does not compute labels if they are already in the request (add a flag `x-pms-display-only: 1` or a body field). The gateway dials the doctor address itself; the dashboard setting stays, but the ACK sends `doctor_endpoint: ""` so the ESP32 stops mirroring.
- **Simpler but worse:** keep the ESP32 mirror for display and have the doctor UI skip task work when the request has the display header. Two senders still cost the ESP32 two HTTP calls per packet.

### Timing limit on the ESP32 ACK

The ESP32 waits up to 2 s for the gateway ACK. The gateway must answer inside that window. Set the task deadline to 600 to 800 ms. If no node returns in time, return the result of `F_admin` (local, always fast) or return 503; the ESP32 then buffers the packet in its ring buffer. Do not hold the ACK for a slow remote node.

---

## 4. Code changes

### A. Doctor laptop: `FrontEnd/my-app`

1. **New `src/lib/fog-node.ts`**
   - Node config from env: `FOG_NODE_ID` (default `F_doctor`), `FOG_NODE_NAME`, `FOG_AUTH_TOKEN`, `GATEWAY_URL`, `FOG_QUEUE_LIMIT`, `FOG_SUPPORTED_TASKS`.
   - Small in-process FIFO queue (array plus one worker loop, one task at a time per node is enough to keep queue time honest). Track `inFlight`, `queuedEstimates[]`, and an EMA `unitsPerMs`.
   - `measureCapacity()` with a warmup task at startup.
   - `registerWithGateway()` and `sendHeartbeat()` every 1 s using `fetch` to `POST ${GATEWAY_URL}/api/v1/nodes/heartbeat`. Stop with `unregister` on shutdown (`SIGTERM`/`SIGINT`) and send `status: "DISCONNECTED"`.
   - `runTask(task)`: call `analyzeVitals()` from `src/lib/clinical.ts`; call `assessReading()` from `src/lib/iot-alerts.ts` if the gateway wants alert decisions on the node; call `storeTelemetryPacket()` from `src/lib/ingest.ts` only for the display copy, not for every fog task, unless the chosen node is always the one that stores. Keep the store owner in one place: **the doctor UI stores when it receives the display copy**.

2. **New `src/app/api/fog/tasks/route.ts`**
   - `POST` handler. Check `Authorization: Bearer <FOG_AUTH_TOKEN>`.
   - Reject with 429 when the queue is full. Reject with 400 on bad input. Reject with 503 when shutting down.
   - Measure `t_queue_ms` (time in queue) and `t_processing_ms` (time in `runTask`), return the result JSON from section 3.
   - Use `export const dynamic = "force-dynamic"` and do not cache.

3. **New `src/app/api/fog/heartbeat/route.ts`**
   - `GET` returns the node status, specs, and `current_state` from `fog-node.ts`. Use it if the gateway pulls heartbeats. Export one of the two: push from the node (above) or pull from the gateway. Do not keep both.

4. **Change `src/lib/ingest.ts`**
   - Split `storeTelemetryPacket()` into `prepareTelemetry()` (parse and label, the code that calls `analyzeVitals`) and `saveTelemetry()`. The fog worker can then run labels on request and store without a second label pass.
   - Accept an optional `precomputed` argument (rhythm, SpO2 status, fused HR) so a display copy does not compute labels again.
   - `analyzeVitals()` name exists in `src/lib/clinical.ts`; `assessReading()` exists in `src/lib/iot-alerts.ts`.

5. **Change `src/app/api/v1/telemetry/request/route.ts`**
   - Keep as the display endpoint. If the body or header says the packet is display-only, store it without re-labeling. When the doctor UI is also the fog node that ran the task, the gateway's display copy must not trigger a second run.

6. **Config and types**
   - `.env.local` additions: `FOG_NODE_ID`, `FOG_NODE_NAME`, `FOG_AUTH_TOKEN`, `GATEWAY_URL`, `FOG_QUEUE_LIMIT=32`, `FOG_SUPPORTED_TASKS=ECG_ANALYSIS,PULSE_SPO2_PROCESS,VITALS_FUSION`.
   - `src/lib/type.ts`: add optional `analysis_source_node`, `fog_t_queue_ms`, `fog_t_processing_ms` to `VitalReading` if the UI should show which node did the work. Optional.
   - No change to `next.config.ts`.

### B. Admin laptop: `patient-tracker/remote-patient-management-system`

1. **`core/models.py`**
   - Add to `FogNode`: `endpoint: str = ""`, `is_local: bool = True`, `last_heartbeat_ms: float = 0.0`, `compute_capacity_units_per_ms` already lives in `compute_capacity_units_per_ms`; keep it.
   - `is_eligible()` stays the same. Staleness is checked in the runtime before calling it.

2. **`core/fog_runtime.py`**
   - Replace `_build_base_nodes()` with a registry loaded from config. Keep a `demo` flag to use F1 to F4 with the simulation when no real node is configured; do not mix simulated and real nodes in one selection.
   - `update_node_heartbeat(payload)`: verify `health_token`, upsert by `node_id` (accept a new node after it sends a valid token), update specs, memory, queue, capacity, and `last_heartbeat_ms`. Add `prune_stale_nodes(max_age_ms=3000)` and call it in `_drain_queues_locked()` and before each selection.
   - `_drain_queues_locked()`: subtract elapsed time only for simulated nodes. For real nodes, queue value comes from heartbeats and outstanding dispatch.
   - New `_dispatch_to_node(node, task, deadline_ms)` using `urllib.request` (or a small `http.client` call) with a timeout of `deadline_ms`. Measure wall time around the call. Read `t_queue_ms` and `t_processing_ms` from the result. Treat timeout, non-2xx, and bad JSON as failure.
   - `process_telemetry_request()`:
     - Take a registry snapshot and run Nearest-Node and Round-Robin on deep copies, as now.
     - Run `LFNSEngine.select_node()` on the live registry.
     - Dispatch to the chosen node. On failure: mark it `DISCONNECTED` for this request, exclude it, and try the next-best eligible node (at most 2 tries). If none, fall back to `F_admin` or return 503.
     - Replace the jitter block with measured `t_network`, `t_queue`, `t_processing`.
     - Update the RTT EMA from measured `t_network` on every valid result.
     - Use the node's returned `analysis` as the result. Keep `_execute_clinical_analysis()` for `F_admin` and for the fallback.
     - Return the ACK with `doctor_endpoint: ""` when the gateway forwards the display copy itself.
     - After a successful task, forward the display copy to the doctor UI's `/api/v1/telemetry/request` with the display flag. Do this in a short background thread or after sending the ACK so it does not add to the ACK time.
   - `get_dashboard_snapshot()`: include registry nodes with source (`real` or `simulated`), heartbeat age, queue, and RTT.

3. **`gateway_server.py`**
   - Add token check on `/api/v1/nodes/heartbeat` (header `X-Fog-Token` or shared secret in env `FOG_AUTH_TOKEN`). Return 401 on a bad token.
   - Add `GET /api/v1/nodes` for the node list and `DELETE /api/v1/nodes/<id>` if needed.
   - Limit `/api/v1/telemetry/request` to the ESP32 only; no auth today, add a device token if this runs on a shared LAN.
   - Change the admin dashboard HTML: show registered nodes from the snapshot instead of only F1 to F4. Keep the scenario buttons only when `--demo` is on. Hide or relabel "Fog Scenario" in real mode.
   - Doctor endpoint setting: keep saving the host and port. The gateway uses it to send the display copy. The ACK no longer needs to send it to the ESP32.
   - `ThreadingHTTPServer` is already used, so concurrent heartbeats and telemetry are fine. Guard all registry reads with `self._lock`.

4. **Tests / docs**
   - `DATA_SCHEMAS.md`: replace section 2 ACK and section 3 heartbeat with the schemas above; add the task/result schemas.
   - `ARCHITECTURE.md`: change step 3 and 4 to say that `T_processing` and `T_queue` come from heartbeats and measured times.
   - `README.md`: add the two-laptop setup steps.

### C. ESP32-S3 firmware: `esp32_gateway_client.ino`

**Recommended: one small change only.**

- Keep `GATEWAY_ENDPOINT` and all sampling code as is.
- The gateway no longer sends a `doctor_endpoint` in the ACK, so the firmware naturally stops mirroring. `applyDoctorConfigFromAck()` only writes to flash when the field is present. To clear an old saved value, either clear the `pms-link` namespace once or change `applyDoctorConfigFromAck()` to clear `doctor_ep` when the ACK has the field empty.
- Optional: parse `node` and `t_resp_ms` from the ACK for the serial log and the RGB LED. No scheduling logic.

**Alternative (edge-assisted choice between two dashboards), not recommended as a first step:**

- Save a small array of endpoints in NVS (`gateway`, `doctor`), track an EMA of each endpoint's response time from the ACK, send to the best one, and fail over on timeout.
- This is not LFNS: the ESP32 still has no cluster state, memory, or queue data. It also doubles the blocking HTTP work in `TaskWiFiTransmission`, which already can stall for seconds when one endpoint is down. If the doctor laptop is running the Next.js UI, the gateway is the only component that can pick it as a compute node.

Do not try to run the full LFNS engine on the ESP32. The reasons are in section 2.

---

## 5. Suggested implementation order

1. Add the two `/api/fog/*` routes and `fog-node.ts` on the doctor laptop. Test with curl from the admin laptop.
2. Add the registry, token check, and heartbeat upsert in the gateway. Confirm `GET /api/v1/state` lists `F_doctor` with a live heartbeat age.
3. Add dispatch, real timing, fallback, and the display copy. Turn off the ESP32 mirror.
4. Show real and simulated nodes correctly on the admin dashboard.
5. Update the docs and schemas.

## 6. Checks to run after the change

- Both laptops on the same LAN. Start the gateway, the doctor UI with fog mode on, and the ESP32 or `iot/simulate_device.py`.
- Heartbeat appears for `F_doctor`. Kill the doctor UI: the node goes stale after about 3 s and LFNS stops picking it.
- With the doctor laptop slower (CPU load) or its queue full, LFNS should pick `F_admin` more often; verify in `candidate_estimates_ms`.
- The packet is stored once in `data/pms.json` per request. No duplicate reading or alert.
- Measured `t_processing_ms` from the node is close to the estimate that LFNS used.
- Gateway ACK stays under 2 s; disconnect a node during load and confirm the ESP32 buffers packets and resends them.
- Baselines match the same registry and the same pre-dispatch state as LFNS.

## 7. Open choices

- Which laptop stores the data: the doctor UI (recommended) or the gateway. Only one should write each reading.
- Auth: a shared token is enough for a LAN demo. Role-based login is a separate task.
- Clock: the gateway uses its own clock for RTT and timeouts. Heartbeat `timestamp_ms` is only used for age checks if the clocks are close; prefer the gateway's own receive time.
- If the doctor UI must always show all beds live, the gateway must send a display copy for every packet, even when another node did the compute. That adds one HTTP call per packet on the gateway.
