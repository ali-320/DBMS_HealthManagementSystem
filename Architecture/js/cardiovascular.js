/**
 * Cardiovascular Monitor — Interactive 3D Architecture Visualization (v4)
 *
 * Fixes from v3:
 * - Continuous 360° auto-rotate (no oscillation)
 * - Arrows track orbiting sensors: head on sensor, tail on body part
 * - Smooth focal-point zoom without lag
 * - Drag mode preserved across WiFi view transitions
 * - WiFi on software side is LEFT of database with arrow pointing right
 * - Green text: "Click on the wifi to view software" / "Click on the wifi to view hardware"
 */

(function () {
  'use strict';

  // ─── State ────────────────────────────────────────────────────────────────
  var view = 'hardware';
  var dragMode = false;
  var transitioning = false;
  var autoRotateAngle = 0;
  var clickStart = { x: 0, y: 0 };

  // ─── Three.js essentials ───────────────────────────────────────────────────
  var scene, camera, renderer, controls, raycaster, mouse;
  var transition = null;
  var DURATION = 1400;
  var cameraBase = { pos: [0, 6, 18], look: [0, 0, 0] };
  var zoomTarget = null; // target camera position for smooth zoom

  // ─── Colours ───────────────────────────────────────────────────────────────
  var C = {
    blue:       0x1d8cf8,
    brightBlue: 0x3ea6ff,
    cyan:       0x00F0FF,
    red:        0xEF4444,
    green:      0x22C55E,
    white:      0xE5E7EB,
    darkGrid:   0x0a1628,
    gridLine:   0x142840,
  };

  // ─── Materials ─────────────────────────────────────────────────────────────
  var M = {
    blueWire:   new THREE.LineBasicMaterial({ color: C.blue,       transparent: true, opacity: 0.95 }),
    brightWire: new THREE.LineBasicMaterial({ color: C.brightBlue, transparent: true, opacity: 0.85 }),
    cyanWire:   new THREE.LineBasicMaterial({ color: C.cyan,       transparent: true, opacity: 0.75 }),
    greenWire:  new THREE.LineBasicMaterial({ color: C.green,      transparent: true, opacity: 0.95 }),
    redWire:    new THREE.LineBasicMaterial({ color: C.red,        transparent: true, opacity: 0.85 }),
    grayWire:   new THREE.LineBasicMaterial({ color: 0x4B5563,     transparent: true, opacity: 0.3 }),
    hit:        new THREE.MeshBasicMaterial({ visible: false }),
    blueFill:   new THREE.MeshBasicMaterial({ color: C.blue,       transparent: true, opacity: 0.12 }),
    cyanFill:   new THREE.MeshBasicMaterial({ color: C.cyan,       transparent: true, opacity: 0.08 }),
    greenFill:  new THREE.MeshBasicMaterial({ color: C.green,      transparent: true, opacity: 0.10 }),
  };

  // ═══════════════════════════════════════════════════════════════════════════
  //  GEOMETRY HELPERS
  // ═══════════════════════════════════════════════════════════════════════════

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function labelSprite(text, color, fontSize) {
    fontSize = fontSize || 38;
    var c = document.createElement('canvas');
    var ctx = c.getContext('2d');
    var scale = 2;
    var w = 640, h = 160;
    c.width = w * scale; c.height = h * scale;
    ctx.scale(scale, scale);
    ctx.fillStyle = 'rgba(5,8,16,0.92)';
    ctx.strokeStyle = color || '#EF4444';
    ctx.lineWidth = 3;
    roundRect(ctx, 6, 6, w - 12, h - 12, 12);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = color || '#EF4444';
    ctx.font = 'bold ' + fontSize + 'px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h / 2);
    var sp = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false })
    );
    sp.scale.set(3.2, 0.8, 1);
    sp.renderOrder = 999;
    return sp;
  }

  function labelSpriteSmall(text, color, fontSize) {
    fontSize = fontSize || 28;
    var sp = labelSprite(text, color, fontSize);
    sp.scale.set(3, 0.8, 1);
    return sp;
  }

  // Small text label for the patient sensor detail view.
  function detailLabel(text, opts) {
    opts = opts || {};
    var fontPx = opts.fontPx || 30;
    var w = opts.canvasW || 760;
    var h = opts.canvasH || 80;
    var c = document.createElement('canvas');
    var ctx = c.getContext('2d');
    var scale = 2;
    c.width = w * scale; c.height = h * scale;
    ctx.scale(scale, scale);
    if (opts.bg !== false) {
      ctx.fillStyle = opts.bg || 'rgba(5,8,16,0.72)';
      roundRect(ctx, 2, 2, w - 4, h - 4, 12);
      ctx.fill();
    }
    if (opts.border) {
      ctx.strokeStyle = opts.border;
      ctx.lineWidth = 2;
      roundRect(ctx, 2, 2, w - 4, h - 4, 12);
      ctx.stroke();
    }
    ctx.fillStyle = opts.color || '#E5E7EB';
    ctx.font = (opts.weight || 'bold') + ' ' + fontPx + 'px monospace';
    ctx.textAlign = opts.align || 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, opts.align === 'left' ? 18 : w / 2, h / 2 + 2);
    var tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    var sp = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false })
    );
    sp.scale.set(opts.scaleX || 3.2, opts.scaleY || 0.42, 1);
    sp.renderOrder = 999;
    return sp;
  }

  function wireBox(w, h, d, mat) {
    var g = new THREE.Group();
    var b = new THREE.BoxGeometry(w, h, d);
    g.add(new THREE.LineSegments(new THREE.EdgesGeometry(b), mat || M.blueWire));
    var m = new THREE.Mesh(b, M.hit); g.add(m); return g;
  }

  function wireCyl(rt, rb, ht, seg, mat) {
    var g = new THREE.Group();
    var c = new THREE.CylinderGeometry(rt, rb, ht, seg);
    g.add(new THREE.LineSegments(new THREE.EdgesGeometry(c), mat || M.blueWire));
    var m = new THREE.Mesh(c, M.hit); g.add(m); return g;
  }

  function arrow(len, mat, headSize) {
    headSize = headSize || 0.18;
    var g = new THREE.Group();
    var shaft = new THREE.CylinderGeometry(0.03, 0.03, len, 6);
    shaft.rotateZ(Math.PI / 2);
    g.add(new THREE.LineSegments(new THREE.EdgesGeometry(shaft), mat || M.greenWire));
    var head = new THREE.ConeGeometry(headSize, headSize * 2.0, 8);
    head.rotateZ(-Math.PI / 2);
    var m = new THREE.Mesh(head, M.hit);
    m.position.x = len / 2 + headSize;
    g.add(m);
    var e = new THREE.LineSegments(new THREE.EdgesGeometry(head), mat || M.greenWire);
    e.position.copy(m.position);
    g.add(e);
    return g;
  }

  function arrowVertical(len, mat, headSize) {
    headSize = headSize || 0.18;
    var g = new THREE.Group();
    var shaft = new THREE.CylinderGeometry(0.03, 0.03, len, 6);
    g.add(new THREE.LineSegments(new THREE.EdgesGeometry(shaft), mat || M.greenWire));
    var head = new THREE.ConeGeometry(headSize, headSize * 2.0, 8);
    head.rotateZ(Math.PI);
    var m = new THREE.Mesh(head, M.hit);
    m.position.y = -len / 2 - headSize;
    g.add(m);
    var e = new THREE.LineSegments(new THREE.EdgesGeometry(head), mat || M.greenWire);
    e.position.copy(m.position);
    g.add(e);
    return g;
  }

  /**
   * Create a green arrow from (x1,y1) to (x2,y2) in 2D (XY plane).
   * Head points toward (x2,y2).
   */
  function makeArrowBetween(x1, y1, x2, y2, mat, headSize) {
    headSize = headSize || 0.16;
    var dx = x2 - x1;
    var dy = y2 - y1;
    var len = Math.sqrt(dx * dx + dy * dy);
    if (len < 0.01) return new THREE.Group();
    var angle = Math.atan2(dy, dx);

    var g = new THREE.Group();
    // shaft
    var shaft = new THREE.CylinderGeometry(0.025, 0.025, len, 6);
    var shaftMesh = new THREE.LineSegments(new THREE.EdgesGeometry(shaft), mat || M.greenWire);
    shaftMesh.rotation.z = Math.PI / 2;
    g.add(shaftMesh);
    // head at the end
    var head = new THREE.ConeGeometry(headSize, headSize * 2.0, 8);
    head.rotateZ(-Math.PI / 2);
    var headMesh = new THREE.Mesh(head, M.hit);
    headMesh.position.x = len / 2 + headSize;
    g.add(headMesh);
    var headEdge = new THREE.LineSegments(new THREE.EdgesGeometry(head), mat || M.greenWire);
    headEdge.position.copy(headMesh.position);
    g.add(headEdge);

    g.position.set(x1, y1, 0);
    g.rotation.z = angle;
    return g;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  STICKMAN FACTORY
  // ═══════════════════════════════════════════════════════════════════════════

  function stickman(headColor, bodyColor) {
    var g = new THREE.Group();
    var hg = new THREE.SphereGeometry(0.38, 10, 8);
    g.add(new THREE.LineSegments(new THREE.EdgesGeometry(hg), headColor || M.cyanWire).translateY(2.05));
    var tg = new THREE.CylinderGeometry(0.08, 0.08, 1.5, 6);
    g.add(new THREE.LineSegments(new THREE.EdgesGeometry(tg), bodyColor || M.blueWire).translateY(0.9));
    var armG = new THREE.CylinderGeometry(0.04, 0.04, 1.2, 4);
    var armL = new THREE.LineSegments(new THREE.EdgesGeometry(armG), bodyColor || M.blueWire);
    armL.position.set(-0.6, 1.35, 0); armL.rotation.z = Math.PI / 2 + 0.15; g.add(armL);
    var armR = new THREE.LineSegments(new THREE.EdgesGeometry(armG), bodyColor || M.blueWire);
    armR.position.set(0.6, 1.35, 0); armR.rotation.z = -(Math.PI / 2 + 0.15); g.add(armR);
    var legG = new THREE.CylinderGeometry(0.04, 0.04, 1.3, 4);
    var legL = new THREE.LineSegments(new THREE.EdgesGeometry(legG), bodyColor || M.blueWire);
    legL.position.set(-0.25, -0.05, 0); legL.rotation.z = 0.18; g.add(legL);
    var legR = new THREE.LineSegments(new THREE.EdgesGeometry(legG), bodyColor || M.blueWire);
    legR.position.set(0.25, -0.05, 0); legR.rotation.z = -0.18; g.add(legR);
    return g;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  GEOMETRIC GRID FLOOR
  // ═══════════════════════════════════════════════════════════════════════════

  function gridFloor(y) {
    var g = new THREE.Group();
    var grid = new THREE.GridHelper(40, 40, C.gridLine, C.darkGrid);
    grid.position.y = y || -2.5;
    g.add(grid);
    var plane = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 40),
      new THREE.MeshBasicMaterial({ color: C.blue, transparent: true, opacity: 0.03, side: THREE.DoubleSide })
    );
    plane.rotation.x = -Math.PI / 2;
    plane.position.y = y || -2.5;
    g.add(plane);
    return g;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  WiFi SIGNAL (reusable)
  // ═══════════════════════════════════════════════════════════════════════════

  function createWiFiGroup(name) {
    var wifiGroup = new THREE.Group();
    wifiGroup.name = name || 'wifi';

    var arc1 = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.TorusGeometry(0.55, 0.025, 4, 16, Math.PI * 1.1)),
      M.cyanWire
    );
    arc1.userData.pulse = true; arc1.userData.idx = 0;
    wifiGroup.add(arc1);
    var arc2 = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.TorusGeometry(0.38, 0.025, 4, 16, Math.PI * 1.1)),
      M.cyanWire
    );
    arc2.userData.pulse = true; arc2.userData.idx = 1;
    wifiGroup.add(arc2);
    wifiGroup.add(new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.SphereGeometry(0.08, 6, 4)),
      M.cyanWire
    ));
    var wfHit = new THREE.Mesh(new THREE.SphereGeometry(1.2, 8, 6), M.hit);
    wfHit.name = name || 'wifi';
    wifiGroup.add(wfHit);

    return wifiGroup;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  PMS SCREEN WITH ANALYSIS GRAPHS
  // ═══════════════════════════════════════════════════════════════════════════

  function createAdminScreenTexture() {
    var c = document.createElement('canvas');
    c.width = 1024; c.height = 640;
    var ctx = c.getContext('2d');

    ctx.fillStyle = '#0a1628';
    ctx.fillRect(0, 0, 1024, 640);
    ctx.strokeStyle = '#1d8cf8';
    ctx.lineWidth = 3;
    ctx.strokeRect(10, 10, 1004, 620);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#3ea6ff';
    ctx.font = 'bold 28px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('ADMIN DASHBOARD \u2014 LFNS GATEWAY', 512, 45);
    ctx.textAlign = 'left';

    // Live vitals card
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(30, 70, 468, 250);
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 16px monospace';
    ctx.fillText('LIVE VITALS \u00B7 ESP32-S3 STREAM', 46, 98);

    ctx.strokeStyle = '#22C55E';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (var x = 46; x < 478; x++) {
      var t = (x - 46) / 55;
      var y = 152;
      var phase = t % 1.0;
      if (phase > 0.35 && phase < 0.40) y -= 42;
      else if (phase > 0.40 && phase < 0.45) y += 26;
      else if (phase > 0.45 && phase < 0.50) y -= 12;
      else y += Math.sin(phase * Math.PI * 2) * 2;
      if (x === 46) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.fillStyle = '#22C55E';
    ctx.font = 'bold 18px monospace';
    ctx.fillText('ECG 72 BPM   RR 833 ms', 46, 208);
    ctx.fillStyle = '#00F0FF';
    ctx.fillText('SpO2 97 %   PULSE 78 BPM', 46, 238);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '15px monospace';
    ctx.fillText('Contact: leads on \u00B7 finger on \u00B7 buffer 0', 46, 268);
    ctx.fillStyle = '#22C55E';
    ctx.font = 'bold 16px monospace';
    ctx.fillText('\u25CF ESP32 ONLINE', 46, 300);

    // Doctor link card
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(520, 70, 474, 250);
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 16px monospace';
    ctx.fillText('DOCTOR FRONTEND LINK', 536, 98);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(536, 116, 280, 42);
    ctx.fillRect(832, 116, 120, 42);
    ctx.strokeStyle = '#334155';
    ctx.strokeRect(536, 116, 280, 42);
    ctx.strokeRect(832, 116, 120, 42);
    ctx.fillStyle = '#E5E7EB';
    ctx.font = '18px monospace';
    ctx.fillText('192.168.1.50', 548, 144);
    ctx.fillText('3000', 846, 144);
    ctx.fillStyle = '#1d8cf8';
    ctx.fillRect(536, 176, 252, 42);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 16px monospace';
    ctx.fillText('SAVE & PUSH TO ESP32', 552, 203);
    ctx.fillStyle = '#22C55E';
    ctx.font = '16px monospace';
    ctx.fillText('Published: doctor_endpoint in ACK', 536, 252);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '15px monospace';
    ctx.fillText('ESP32 posts each packet to gateway + doctor', 536, 282);
    ctx.fillText('Disable keeps the last saved address', 536, 306);

    // Fog nodes row
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 16px monospace';
    ctx.fillText('FOG NODES (LFNS)', 30, 358);
    var nodes = [
      { id: 'F1', name: 'Ward Gateway', state: 'queue high' },
      { id: 'F2', name: 'Caregiver Tablet', state: 'ready' },
      { id: 'F3', name: 'Clinic Server', state: 'SELECTED', pick: true },
      { id: 'F4', name: 'Hospital Server', state: 'ready' }
    ];
    for (var ni = 0; ni < nodes.length; ni++) {
      var nx = 30 + ni * 246;
      ctx.strokeStyle = nodes[ni].pick ? '#22C55E' : '#334155';
      ctx.fillStyle = nodes[ni].pick ? 'rgba(34,197,94,0.12)' : '#0f172a';
      ctx.fillRect(nx, 374, 226, 130);
      ctx.strokeRect(nx, 374, 226, 130);
      ctx.fillStyle = nodes[ni].pick ? '#22C55E' : '#3ea6ff';
      ctx.font = 'bold 22px monospace';
      ctx.fillText(nodes[ni].id, nx + 14, 408);
      ctx.fillStyle = '#E5E7EB';
      ctx.font = '15px monospace';
      ctx.fillText(nodes[ni].name, nx + 14, 436);
      ctx.fillStyle = nodes[ni].pick ? '#22C55E' : '#00F0FF';
      ctx.font = 'bold 18px monospace';
      ctx.fillText(nodes[ni].state, nx + 14, 470);
      if (nodes[ni].pick) {
        ctx.fillStyle = '#22C55E';
        ctx.font = '15px monospace';
        ctx.fillText('55 ms \u00B7 lowest estimate', nx + 14, 494);
      }
    }

    // Bottom KPI strip
    ctx.fillStyle = '#3ea6ff';
    ctx.font = 'bold 16px monospace';
    ctx.fillText('LFNS 55 ms   |   Nearest 145 ms   |   Reduction 62.07 %   |   Cloud synced', 30, 560);

    ctx.fillStyle = '#64748b';
    ctx.font = '14px monospace';
    ctx.fillText('Bio-Medical Engineer \u00B7 gateway localhost:8080 \u00B7 live view from /api/v1/state', 30, 600);

    var tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  function createPMSScreenTexture() {
    var c = document.createElement('canvas');
    c.width = 1024; c.height = 640;
    var ctx = c.getContext('2d');

    ctx.fillStyle = '#0a1628';
    ctx.fillRect(0, 0, 1024, 640);
    ctx.strokeStyle = '#1d8cf8';
    ctx.lineWidth = 3;
    ctx.strokeRect(10, 10, 1004, 620);

    ctx.fillStyle = '#3ea6ff';
    ctx.font = 'bold 28px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('PATIENT MANAGEMENT SYSTEM', 512, 45);

    // ECG waveform
    ctx.strokeStyle = '#22C55E';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (var x = 40; x < 340; x++) {
      var t = (x - 40) / 60;
      var y = 120;
      var phase = t % 1.0;
      if (phase > 0.35 && phase < 0.40) y -= 50;
      else if (phase > 0.40 && phase < 0.45) y += 30;
      else if (phase > 0.45 && phase < 0.50) y -= 15;
      else y += Math.sin(phase * Math.PI * 2) * 2;
      if (x === 40) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.fillStyle = '#22C55E';
    ctx.font = '16px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('ECG', 40, 90);

    // SpO2 bar chart
    ctx.fillStyle = '#00F0FF';
    ctx.font = '16px monospace';
    ctx.fillText('SpO\u2082', 400, 90);
    var spo2Vals = [94, 96, 97, 95, 98, 96, 97, 95];
    spo2Vals.forEach(function (v, i) {
      var barH = (v - 90) * 12;
      ctx.fillStyle = v >= 96 ? '#22C55E' : '#EF4444';
      ctx.fillRect(400 + i * 38, 180 - barH, 30, barH);
    });
    ctx.fillStyle = '#3ea6ff';
    ctx.fillText('97%', 400, 200);

    // NIBP line graph
    ctx.strokeStyle = '#8A2BE2';
    ctx.lineWidth = 2;
    ctx.beginPath();
    var nibpVals = [120, 122, 118, 125, 121, 119, 123, 120, 124, 122, 118, 121];
    nibpVals.forEach(function (v, i) {
      var px = 660 + i * 28;
      var py = 200 - (v - 110) * 4;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.fillStyle = '#8A2BE2';
    ctx.font = '16px monospace';
    ctx.fillText('NIBP', 660, 90);
    ctx.fillText('122/78 mmHg', 660, 200);

    ctx.fillStyle = '#1d8cf8';
    ctx.font = '14px monospace';
    ctx.fillText('HR: 72 bpm   |   Temp: 36.8\u00B0C   |   Resp: 16 /min', 180, 310);

    ctx.strokeStyle = '#EF4444';
    ctx.lineWidth = 2;
    ctx.strokeRect(40, 340, 944, 80);
    ctx.fillStyle = 'rgba(239,68,68,0.1)';
    ctx.fillRect(40, 340, 944, 80);
    ctx.fillStyle = '#EF4444';
    ctx.font = 'bold 18px monospace';
    ctx.fillText('\u26A0  ANOMALY DETECTED \u2014 Awaiting doctor confirmation', 512, 385);

    ctx.fillStyle = '#64748b';
    ctx.font = '14px monospace';
    ctx.fillText('Patient: Ahmed Khan  |  ID: T3-0041  |  Bed: C-12  |  Monitor: Live', 180, 590);

    var tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  SCENE BUILDER — HARDWARE
  // ═══════════════════════════════════════════════════════════════════════════

  function buildHardware() {
    var sc = new THREE.Group();
    sc.name = 'hw';

    sc.add(gridFloor(-2.5));

    // ── Patient stickman at CENTER (shifted left for room) ─────────────────
    var patient = stickman(M.cyanWire, M.blueWire);
    patient.name = 'patient';
    patient.position.set(-2, 0, 0);
    var patientHit = new THREE.Mesh(new THREE.SphereGeometry(1.7, 10, 8), M.hit);
    patientHit.position.set(0, 1.0, 0);
    patientHit.name = 'patient-hit';
    patient.add(patientHit);
    sc.add(patient);
    sc.add(labelSpriteSmall('PATIENT', '#22C55E', 70).translateX(-2).translateY(3.2));

    // ── Sensor components (orbit around patient) ────────────────────────────
    var orbitRadius = 4.5;
    var sensorDefs = [
      { name: 'ecg',  label: 'ECG \u00D7 3',     offset: 0             },
      { name: 'spo2', label: 'SpO\u2082 CLIP',   offset: Math.PI * 2/3 },
      
    ];

    // 1) ECG Electrodes
    var ecgGroup = new THREE.Group();
    ecgGroup.name = 'ecg';
    ecgGroup.userData = { orbit: true, radius: orbitRadius, speed: 0.25, offset: 0 };
    for (var i = 0; i < 3; i++) {
      var pad = wireCyl(0.22, 0.22, 0.08, 12, M.brightWire);
      pad.position.set((i - 1) * 0.55, 0, 0);
      ecgGroup.add(pad);
      var nub = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 4), M.hit);
      nub.position.set((i - 1) * 0.55, 0.06, 0);
      ecgGroup.add(nub);
      var nubEdge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.SphereGeometry(0.06, 6, 4)), M.cyanWire);
      nubEdge.position.copy(nub.position);
      ecgGroup.add(nubEdge);
    }
    var cableG = new THREE.CylinderGeometry(0.025, 0.025, 2.0, 6);
    var cable = new THREE.LineSegments(new THREE.EdgesGeometry(cableG), M.blueWire);
    cable.rotation.z = Math.PI / 2;
    cable.position.y = -0.7;
    ecgGroup.add(cable);
    sc.add(ecgGroup);

    // 2) SpO2 Clip
    var spo2Group = new THREE.Group();
    spo2Group.name = 'spo2';
    spo2Group.userData = { orbit: true, radius: orbitRadius, speed: 0.25, offset: Math.PI * 2/3 };
    var clipBody = wireBox(1.0, 0.3, 0.5, M.brightWire);
    clipBody.position.y = 0.12;
    spo2Group.add(clipBody);
    var jaw = wireBox(0.9, 0.15, 0.45, M.blueWire);
    jaw.position.y = -0.12;
    spo2Group.add(jaw);
    var hinge = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.TorusGeometry(0.12, 0.02, 4, 12)),
      M.cyanWire
    );
    hinge.position.set(-0.35, 0, 0); hinge.rotation.y = Math.PI / 2;
    spo2Group.add(hinge);
    sc.add(spo2Group);

    // Labels for sensors
    ecgGroup.add(labelSpriteSmall('ECG \u00D7 3', '#EF4444', 70).translateY(1.1));
    spo2Group.add(labelSpriteSmall('SpO\u2082 CLIP', '#EF4444', 70).translateY(1.0));

    // ── Green arrows: patient center → sensor (dynamic, updated in loop) ───
    var arrowHolder = new THREE.Group();
    arrowHolder.name = 'arrowHolder';
    for (var ai = 0; ai < 2; ai++) {
      var placeholder = new THREE.Group();
      placeholder.userData = { arrowIndex: ai };
      arrowHolder.add(placeholder);
    }
    sc.add(arrowHolder);

    // ── ESP32 (right side) ──────────────────────────────────────────────────
    var esp = new THREE.Group();
    esp.name = 'esp32';
    esp.position.set(7.7, 0, 0);
    var board = wireBox(2.8, 1.4, 0.3, M.brightWire);
    esp.add(board);
    var chip = wireBox(1.0, 1.0, 0.15, M.blueWire);
    chip.position.set(0, 0, 0.15);
    esp.add(chip);
    for (var row = -1; row <= 1; row += 2) {
      for (var pi = 0; pi < 10; pi++) {
        var pin = new THREE.LineSegments(
          new THREE.EdgesGeometry(new THREE.BoxGeometry(0.06, 0.3, 0.06)),
          M.blueWire
        );
        pin.position.set(-1.1 + pi * 0.25, row * 0.85, 0);
        esp.add(pin);
      }
    }
    var usb = wireBox(0.45, 0.25, 0.2, M.cyanWire);
    usb.position.set(-1.35, 0, 0);
    esp.add(usb);
    var espHit = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.0, 1.0), M.hit);
    espHit.name = 'esp32-hit';
    esp.add(espHit);
    sc.add(esp);
    sc.add(labelSpriteSmall('ESP32', '#EF4444', 70).translateX(7.7).translateY(1.8));

    // ── WiFi Signal (right of ESP32) ───────────────────────────────────────
    var wifiGroup = createWiFiGroup('wifi');
    wifiGroup.position.set(12.4, 1.8, 0);

    var wifiAdminGroup = createWiFiGroup('wifi-admin');
    wifiAdminGroup.position.set(12.4, -1.8, 0);
    sc.add(wifiAdminGroup);
    sc.add(wifiGroup);

    // Green text to the RIGHT of WiFi
    var wifiLabel = labelSpriteSmall('DOCTOR DASHBOARD', '#22C55E', 36);
    wifiLabel.position.set(12.4, 2.95, 0);
    wifiLabel.scale.set(3.0, 0.72, 1);
    wifiLabel.userData.isStatic = true;
    sc.add(wifiLabel);

    var wifiAdminLabel = labelSpriteSmall('ADMIN DASHBOARD', '#22C55E', 36);
    wifiAdminLabel.position.set(12.4, -2.95, 0);
    wifiAdminLabel.scale.set(3.0, 0.72, 1);
    wifiAdminLabel.userData.isStatic = true;
    sc.add(wifiAdminLabel);

    // green arrows ESP32 → two WiFi icons (doctor + admin)
    var espToWifi = makeArrowBetween(9.7, 0.45, 11.15, 1.45, M.greenWire, 0.18);
    var espToWifiAdmin = makeArrowBetween(9.7, -0.45, 11.15, -1.45, M.greenWire, 0.18);
    espToWifiAdmin.userData.isStatic = true;
    sc.add(espToWifiAdmin);
    espToWifi.userData.isStatic = true;
    sc.add(espToWifi);

    // ── Big green arrow: sensors → ESP32 ────────────────────────────────────
    var sensorToEsp = arrow(3.0, M.greenWire, 0.28);
    sensorToEsp.position.set(3.5, 0, 0);
    sensorToEsp.userData.isStatic = true;
    sc.add(sensorToEsp);
    sc.add(labelSpriteSmall('VITALS DATA', '#22C55E').translateX(4.0).translateY(-1.2).scale.set(2.0, 0.5, 1));

    return sc;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  SCENE BUILDER — SOFTWARE
  // ═══════════════════════════════════════════════════════════════════════════

  function buildSoftware() {
    var sc = new THREE.Group();
    sc.name = 'sw';

    sc.add(gridFloor(-3.5));

    // ── WiFi Signal — LEFT of database ──────────────────────────────────────
    var wifiSw = createWiFiGroup('wifi-sw');
    wifiSw.position.set(-10.5, 0.5, 0);
    sc.add(wifiSw);

    // Green text to the LEFT of WiFi
    var wifiSwLabel = labelSpriteSmall('CLICK ON THE WIFI TO VIEW HARDWARE', '#22C55E', 33);
    wifiSwLabel.position.set(-10.5, -0.5, 0);
    wifiSwLabel.scale.set(3.0, 1, 1);
    wifiSwLabel.userData.isStatic = true;
    sc.add(wifiSwLabel);

    // ── Database (center-left) ──────────────────────────────────────────────
    var dbGrp = new THREE.Group();
    dbGrp.name = 'database';
    dbGrp.position.set(-6, 0.5, 0);
    var dbBody = wireCyl(1.0, 1.0, 2.2, 16, M.brightWire);
    dbGrp.add(dbBody);
    for (var di = 0; di < 3; di++) {
      var ring = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.TorusGeometry(1.0, 0.02, 4, 20)),
        M.cyanWire
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = -0.65 + di * 0.65;
      dbGrp.add(ring);
    }
    var dbHit = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 2.7, 12), M.hit);
    dbHit.name = 'database-hit';
    dbGrp.add(dbHit);
    sc.add(dbGrp);
    
    var dlabel = labelSpriteSmall('Database', '#EF4444', 70).translateX(-6).translateY(2.5);
    sc.add(dlabel);
    var dlabelHit = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.1, 0.7), M.hit);
    dlabelHit.name = 'database-hit';
    dlabelHit.position.set(-6, 2.5, 0);
    sc.add(dlabelHit);

    // green arrow WiFi → Database (pointing right from WiFi to DB)
    var wifiToDb = makeArrowBetween(-8.7, 0.5, -7.0, 0.5, M.greenWire, 0.18);
    wifiToDb.userData.isStatic = true;
    sc.add(wifiToDb);

    // ── PMS Screen (center) ─────────────────────────────────────────────────
    var pmsGrp = new THREE.Group();
    pmsGrp.position.set(0, 1.5, 0);
    var frame = wireBox(5.0, 3.2, 0.2, M.brightWire);
    pmsGrp.add(frame);
    var screenGeo = new THREE.PlaneGeometry(4.7, 2.9);
    var screenMat = new THREE.MeshBasicMaterial({ map: createPMSScreenTexture() });
    var screen = new THREE.Mesh(screenGeo, screenMat);
    screen.position.z = 0.11;
    pmsGrp.add(screen);
    pmsGrp.add(new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(0.15, 1.0, 0.2)), M.blueWire
    ).translateY(-2.1));
    pmsGrp.add(new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(2.0, 0.06, 0.3)), M.blueWire
    ).translateY(-2.65));
    var pmsHit = new THREE.Mesh(new THREE.BoxGeometry(5.5, 3.7, 0.9), M.hit);
    pmsHit.name = 'pms-hit';
    pmsGrp.add(pmsHit);
    sc.add(pmsGrp);
    sc.add(labelSpriteSmall('PMS', '#EF4444', 70).translateX(0).translateY(4.2));
    var pmsLabelHit = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.1, 0.7), M.hit);
    pmsLabelHit.name = 'pms-hit';
    pmsLabelHit.position.set(0, 4.2, 0);
    sc.add(pmsLabelHit);


    // green arrow Database → PMS (pointing right from DB to PMS)
    var DBToPMS = makeArrowBetween(-4, 0.5, -2.5, 0.5, M.greenWire, 0.18);
    DBToPMS.userData.isStatic = true;
    sc.add(DBToPMS);


    // ── Doctor stickman (right) ─────────────────────────────────────────────
    var doctor = stickman(M.blueWire, M.blueWire);
    doctor.position.set(6.5, 0.5, 0);
    sc.add(doctor);
    sc.add(labelSpriteSmall('DOCTOR', '#EF4444', 60).translateX(6.5).translateY(3.2));

    // bidirectional arrows doctor ↔ PMS
    var arrowD2P = arrow(2.0, M.greenWire);
    arrowD2P.position.set(4.0, 1.0, 0);
    arrowD2P.userData.isStatic = true;
    sc.add(arrowD2P);
    var arrowP2D = arrow(2.0, M.greenWire);
    arrowP2D.rotation.z = Math.PI;
    arrowP2D.position.set(4.0, 0.2, 0);
    arrowP2D.userData.isStatic = true;
    sc.add(arrowP2D);
    sc.add(labelSpriteSmall('ENTERS READINGS', '#22C55E').translateX(5.25).translateY(-1.0).scale.set(1.8, 0.45, 1));

    // ── ML Models (below PMS) ───────────────────────────────────────────────
    var mlNames = 'ML models';
    var vArrow = arrowVertical(1.7, M.greenWire, 0.14);
    vArrow.position.set(-1.5, -1, 0);
    vArrow.userData.isStatic = true;
    sc.add(vArrow);


    sc.add(labelSpriteSmall(mlNames.toUpperCase(), '#EF4444', 60).translateX(-1.5).translateY(-2.5));
    var mlHit = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.2, 0.8), M.hit);
    mlHit.name = 'ml-hit';
    mlHit.position.set(-1.5, -2.5, 0);
    sc.add(mlHit);

    return sc;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  INIT
  // ═══════════════════════════════════════════════════════════════════════════

  function buildPatientDetail() {
    var sc = new THREE.Group();
    sc.name = 'patient-detail';

    sc.add(gridFloor(-4.6));

    var moduleW = 5.0, moduleH = 4.8, moduleY = 0.6, rowH = 0.44;

    // ── SpO2 sensor (left) ──────────────────────────────────────────────────
    var spo2 = new THREE.Group();
    spo2.name = 'spo2-detail';
    spo2.position.set(-5.7, moduleY, 0);
    spo2.add(wireBox(moduleW, moduleH, 0.35, M.brightWire));
    var spo2Back = new THREE.Mesh(
      new THREE.PlaneGeometry(moduleW - 0.2, moduleH - 0.2),
      new THREE.MeshBasicMaterial({ color: C.cyan, transparent: true, opacity: 0.04, side: THREE.DoubleSide })
    );
    spo2Back.position.z = -0.2;
    spo2.add(spo2Back);
    spo2.add(detailLabel('SpO\u2082 SENSOR', { color: '#22C55E', fontPx: 44, canvasW: 760, canvasH: 96, scaleX: 4.2, scaleY: 0.5, border: '#22C55E' }).translateY(1.85));
    spo2.add(detailLabel('MAX30102  \u00B7  Pulse Oximeter', { color: '#00F0FF', fontPx: 30, canvasW: 760, canvasH: 80, scaleX: 4.0, scaleY: 0.4 }).translateY(1.38));
    var spo2Pins = [
      'VIN  \u2192  3.3V',
      'GND  \u2192  GND',
      'SDA  \u2192  GPIO8  (I\u00B2C data)',
      'SCL  \u2192  GPIO9  (I\u00B2C clock)',
      'INT  \u2192  GPIO10  (data ready)',
      'IRD / RD  \u2192  not connected',
    ];
    for (var si = 0; si < spo2Pins.length; si++) {
      spo2.add(detailLabel(spo2Pins[si], { color: '#E5E7EB', fontPx: 31, canvasW: 760, canvasH: 72, scaleX: 4.2, scaleY: 0.38, bg: 'rgba(5,8,16,0.55)', weight: '500' }).translateY(0.82 - si * rowH));
    }
    spo2.add(detailLabel('RED 660 nm  +  IR 880 nm LEDs', { color: '#00F0FF', fontPx: 28, canvasW: 760, canvasH: 72, scaleX: 4.1, scaleY: 0.36, weight: '500' }).translateY(-1.84));
    var spo2Hit = new THREE.Mesh(new THREE.BoxGeometry(moduleW + 0.4, moduleH + 0.8, 0.9), M.hit);
    spo2Hit.name = 'sensor-spo2';
    spo2.add(spo2Hit);
    sc.add(spo2);

    // ── ECG sensor (right) ──────────────────────────────────────────────────
    var ecg = new THREE.Group();
    ecg.name = 'ecg-detail';
    ecg.position.set(5.7, moduleY, 0);
    ecg.add(wireBox(moduleW, moduleH, 0.35, M.brightWire));
    var ecgBack = new THREE.Mesh(
      new THREE.PlaneGeometry(moduleW - 0.2, moduleH - 0.2),
      new THREE.MeshBasicMaterial({ color: C.red, transparent: true, opacity: 0.04, side: THREE.DoubleSide })
    );
    ecgBack.position.z = -0.2;
    ecg.add(ecgBack);
    ecg.add(detailLabel('ECG SENSOR', { color: '#EF4444', fontPx: 44, canvasW: 760, canvasH: 96, scaleX: 4.2, scaleY: 0.5, border: '#EF4444' }).translateY(1.85));
    ecg.add(detailLabel('AD8232  \u00B7  Heart Monitor', { color: '#00F0FF', fontPx: 30, canvasW: 760, canvasH: 80, scaleX: 4.0, scaleY: 0.4 }).translateY(1.38));
    var ecgPins = [
      'OUTPUT  \u2192  GPIO4  (ADC1)',
      'LO+  \u2192  GPIO5  (leads-off)',
      'LO-  \u2192  GPIO6  (leads-off)',
      '3.3V  \u2192  3.3V',
      'GND  \u2192  GND',
      'SDN  \u2192  NC / 3.3V',
    ];
    for (var ei = 0; ei < ecgPins.length; ei++) {
      ecg.add(detailLabel(ecgPins[ei], { color: '#E5E7EB', fontPx: 31, canvasW: 760, canvasH: 72, scaleX: 4.2, scaleY: 0.38, bg: 'rgba(5,8,16,0.55)', weight: '500' }).translateY(0.82 - ei * rowH));
    }
    ecg.add(detailLabel('Electrodes: RA \u00B7 LA \u00B7 RL', { color: '#00F0FF', fontPx: 28, canvasW: 760, canvasH: 72, scaleX: 4.1, scaleY: 0.36, weight: '500' }).translateY(-1.84));
    var ecgHit = new THREE.Mesh(new THREE.BoxGeometry(moduleW + 0.4, moduleH + 0.8, 0.9), M.hit);
    ecgHit.name = 'sensor-ecg';
    ecg.add(ecgHit);
    sc.add(ecg);

    // ── ESP32-S3 at the bottom centre ───────────────────────────────────────
    var esp = new THREE.Group();
    esp.position.set(0, -2.7, 0);
    esp.add(wireBox(2.8, 1.3, 0.35, M.brightWire));
    var chip = wireBox(1.0, 0.7, 0.2, M.blueWire);
    chip.position.z = 0.2;
    esp.add(chip);
    for (var pi = 0; pi < 8; pi++) {
      var pin = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(0.07, 0.26, 0.07)),
        M.blueWire
      );
      pin.position.set(-0.95 + pi * 0.27, 0.78, 0);
      esp.add(pin);
    }
    sc.add(esp);
    sc.add(detailLabel('ESP32-S3', { color: '#3ea6ff', fontPx: 34, canvasW: 420, canvasH: 84, scaleX: 2.2, scaleY: 0.44, border: '#3ea6ff' }).translateY(-3.72));

    // ── Signal wires from both sensors to the ESP32-S3 ──────────────────────
    var wireMat = new THREE.LineBasicMaterial({ color: C.green, transparent: true, opacity: 0.85 });
    function wirePath(points) {
      var geo = new THREE.BufferGeometry().setFromPoints(points);
      return new THREE.Line(geo, wireMat);
    }
    sc.add(wirePath([
      new THREE.Vector3(-3.2, -1.95, 0),
      new THREE.Vector3(-3.2, -2.35, 0),
      new THREE.Vector3(-1.45, -2.35, 0),
    ]));
    sc.add(wirePath([
      new THREE.Vector3(3.2, -1.95, 0),
      new THREE.Vector3(3.2, -2.35, 0),
      new THREE.Vector3(1.45, -2.35, 0),
    ]));
    sc.add(detailLabel('VITALS DATA \u2192 ESP32-S3', { color: '#22C55E', fontPx: 30, canvasW: 760, canvasH: 80, scaleX: 3.4, scaleY: 0.36, bg: false }).translateY(-4.22));

    return sc;
  }

  function buildESP32Detail() {
    var sc = new THREE.Group();
    sc.name = 'esp32-detail';

    sc.add(gridFloor(-4.8));

    // ── ESP32-S3 board blueprint (centre-right) ─────────────────────────────
    var board = new THREE.Group();
    board.position.set(4.3, 0.1, 0);
    board.add(wireBox(3.6, 7.0, 0.4, M.brightWire));
    var inner = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(3.3, 6.7, 0.1)),
      M.blueWire
    );
    inner.position.z = 0.05;
    board.add(inner);

    var chip = wireBox(1.5, 1.5, 0.3, M.cyanWire);
    chip.position.set(0, 0.5, 0.25);
    board.add(chip);
    for (var c = 0; c < 6; c++) {
      var cy = -0.1 + c * 0.24;
      var pinL = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.18, 0.06, 0.06)), M.cyanWire);
      pinL.position.set(-0.84, cy, 0.25);
      board.add(pinL);
      var pinR = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.18, 0.06, 0.06)), M.cyanWire);
      pinR.position.set(0.84, cy, 0.25);
      board.add(pinR);
    }

    // Wi-Fi antenna with a zigzag trace
    var ant = wireBox(2.0, 0.9, 0.12, M.cyanWire);
    ant.position.set(0, 2.9, 0.15);
    board.add(ant);
    var zz = [];
    for (var zi = 0; zi <= 10; zi++) {
      zz.push(new THREE.Vector3(-0.8 + zi * 0.16, zi % 2 === 0 ? 2.75 : 3.05, 0.24));
    }
    board.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(zz), M.cyanWire));

    // USB connector
    var usb = wireBox(0.9, 0.55, 0.3, M.cyanWire);
    usb.position.set(0, -3.15, 0.15);
    board.add(usb);

    // Pin header pads: 22 pins on the left row and 22 on the right row
    var pinTopY = 3.05, pinStep = 0.295;
    for (var i = 0; i < 22; i++) {
      var py = pinTopY - i * pinStep;
      var lp = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.26, 0.16, 0.12)), M.blueWire);
      lp.position.set(-1.45, py, 0.2);
      board.add(lp);
      var rp = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.26, 0.16, 0.12)), M.blueWire);
      rp.position.set(1.45, py, 0.2);
      board.add(rp);
    }
    sc.add(board);

    sc.add(detailLabel('ESP32-S3 PIN BLUEPRINT', { color: '#3ea6ff', fontPx: 42, canvasW: 760, canvasH: 96, scaleX: 5.0, scaleY: 0.6, border: '#3ea6ff' }).translateX(0.6).translateY(4.15));

    // ── Callout lines from connected left-row pins to the sensors ───────────
    var pinWorldX = 4.3 - 1.45;
    var labelX = -2.25;
    var callouts = [
      { pin: 0,  y: 3.15,  text: '3.3V  \u2192  AD8232 + MAX30102 power', color: '#22C55E' },
      { pin: 3,  y: 2.45,  text: 'GPIO4  \u2192  AD8232 OUTPUT (ECG signal)', color: '#EF4444' },
      { pin: 4,  y: 1.75,  text: 'GPIO5  \u2192  AD8232 LO+ (leads-off)', color: '#EF4444' },
      { pin: 5,  y: 1.05,  text: 'GPIO6  \u2192  AD8232 LO- (leads-off)', color: '#EF4444' },
      { pin: 6,  y: 0.35,  text: 'GPIO7  \u2192  spare / AD8232 SDN', color: '#22C55E' },
      { pin: 11, y: -0.35, text: 'GPIO8  \u2192  MAX30102 SDA (I\u00B2C data)', color: '#00F0FF' },
      { pin: 14, y: -1.05, text: 'GPIO9  \u2192  MAX30102 SCL (I\u00B2C clock)', color: '#00F0FF' },
      { pin: 15, y: -1.75, text: 'GPIO10  \u2192  MAX30102 INT (data ready)', color: '#00F0FF' },
      { pin: 21, y: -2.45, text: 'GND  \u2192  common ground', color: '#22C55E' },
    ];
    var calloutMat = new THREE.LineBasicMaterial({ color: C.cyan, transparent: true, opacity: 0.7 });
    var padMat = new THREE.LineBasicMaterial({ color: C.green, transparent: true, opacity: 0.95 });
    for (var k = 0; k < callouts.length; k++) {
      var co = callouts[k];
      var pinWorldY = 0.1 + pinTopY - co.pin * pinStep;
      var pad = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.34, 0.2, 0.18)), padMat);
      pad.position.set(4.3 - 1.45, 0.1 + pinTopY - co.pin * pinStep, 0.26);
      sc.add(pad);
      var pts = [
        new THREE.Vector3(pinWorldX, pinWorldY, 0.15),
        new THREE.Vector3(1.95, pinWorldY, 0.15),
        new THREE.Vector3(1.95, co.y, 0.15),
        new THREE.Vector3(1.45, co.y, 0.15),
      ];
      sc.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), calloutMat));
      sc.add(detailLabel(co.text, { color: co.color, fontPx: 30, canvasW: 860, canvasH: 84, scaleX: 6.8, scaleY: 0.62, bg: 'rgba(5,8,16,0.72)', border: co.color, weight: 'bold' }).translateX(labelX).translateY(co.y));
    }

    // Invisible click targets: the board and the label area
    var boardHit = new THREE.Mesh(new THREE.BoxGeometry(4.0, 7.6, 1.0), M.hit);
    boardHit.name = 'esp32-blueprint';
    boardHit.position.set(4.3, 0.1, 0);
    sc.add(boardHit);
    var areaHit = new THREE.Mesh(new THREE.BoxGeometry(8.0, 7.0, 0.5), M.hit);
    areaHit.name = 'esp32-blueprint';
    areaHit.position.set(-2.1, 0.35, 0);
    sc.add(areaHit);

    return sc;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  SCENE BUILDERS — SOFTWARE DETAIL VIEWS (DATABASE, PMS, ML MODELS)
  // ═══════════════════════════════════════════════════════════════════════════

  function setBackLabel(text) {
    var el = document.getElementById('cviz-back-text');
    if (el) el.textContent = text;
  }

  function setUiHint(text) {
    var el = document.getElementById('cviz-ui-hint');
    var tx = document.getElementById('cviz-ui-hint-text');
    if (!el) return;
    if (text) {
      if (tx) tx.textContent = text;
      el.classList.add('visible');
    } else {
      el.classList.remove('visible');
    }
  }

  function detailPanel(sc, x, y, w, h, color) {
    var g = new THREE.Group();
    g.add(wireBox(w, h, 0.28, M.brightWire));
    var back = new THREE.Mesh(
      new THREE.PlaneGeometry(w - 0.25, h - 0.25),
      new THREE.MeshBasicMaterial({ color: color || C.blue, transparent: true, opacity: 0.045, side: THREE.DoubleSide })
    );
    back.position.z = -0.14;
    g.add(back);
    g.position.set(x, y, 0);
    sc.add(g);
    return g;
  }

  function buildDatabaseDetail() {
    var sc = new THREE.Group();
    sc.name = 'database-detail';
    sc.add(gridFloor(-4.8));

    sc.add(detailLabel('DATABASE  ·  JSON STORAGE BLUEPRINT', { color: '#3ea6ff', fontPx: 48, canvasW: 1000, canvasH: 76, scaleX: 6.6, scaleY: 0.52, border: '#3ea6ff' }).translateY(4.15));

    // ── JSON file document (left) ───────────────────────────────────────────
    var doc = detailPanel(sc, -3.6, 0, 8.4, 7.0, C.blue);
    var jsonLines = [
      { t: '{', c: '#E5E7EB' },
      { t: '  "patients": [ { "code": "T3-0041", ... } ]', c: '#00F0FF' },
      { t: '  "devices": [ { "device_id": "esp32-C12" } ]', c: '#00F0FF' },
      { t: '  "readings": [ { "bpm": 72, "spo2": 97 } ]', c: '#22C55E' },
      { t: '  "alerts": [ { "type": "spo2_low" } ]', c: '#00F0FF' },
      { t: '  "records": [ { "note": "Visit 1" } ]', c: '#00F0FF' },
      { t: '}', c: '#E5E7EB' }
    ];
    for (var li = 0; li < jsonLines.length; li++) {
      doc.add(detailLabel(jsonLines[li].t, { color: jsonLines[li].c, fontPx: 36, canvasW: 1200, canvasH: 60, scaleX: 8.0, scaleY: 0.48, bg: false, align: 'left', weight: '500' }).translateY(2.85 - li * 0.66));
    }
    doc.add(detailLabel('A reading also keeps ecg_window: 48 numbers', { color: '#22C55E', fontPx: 32, canvasW: 1200, canvasH: 60, scaleX: 8.0, scaleY: 0.42, bg: false, weight: '500' }).translateY(-1.90));
    doc.add(detailLabel('File: FrontEnd/my-app/data/pms.json', { color: '#00F0FF', fontPx: 32, canvasW: 1200, canvasH: 60, scaleX: 8.0, scaleY: 0.42, bg: false, weight: '500' }).translateY(-2.65));

    // ── Collections (top-right) ──────────────────────────────────────────────
    var colBox = detailPanel(sc, 5.0, 1.75, 7.4, 3.1, C.blue);
    colBox.add(detailLabel('COLLECTIONS IN ONE FILE', { color: '#3ea6ff', fontPx: 36, canvasW: 1000, canvasH: 60, scaleX: 6.6, scaleY: 0.42, bg: false }).translateY(1.12));
    var colLines = [
      'patients: name, age, code, gender',
      'devices: id, patient, online flag',
      'readings: bpm, spo2, ecg[48], time',
      'alerts: type, severity, ack flag',
      'records: title, notes, date'
    ];
    for (var ci = 0; ci < colLines.length; ci++) {
      colBox.add(detailLabel(colLines[ci], { color: '#E5E7EB', fontPx: 36, canvasW: 1000, canvasH: 56, scaleX: 6.6, scaleY: 0.37, bg: false, weight: '500' }).translateY(0.50 - ci * 0.38));
    }

    // ── How it is saved (bottom-right) ──────────────────────────────────────
    var saveBox = detailPanel(sc, 5.0, -1.85, 7.4, 3.1, C.blue);
    saveBox.add(detailLabel('HOW IT IS SAVED', { color: '#3ea6ff', fontPx: 36, canvasW: 1000, canvasH: 60, scaleX: 6.6, scaleY: 0.42, bg: false }).translateY(1.12));
    var saveLines = [
      'Next.js API writes pms.json',
      'POST adds one reading object',
      'File reloads after server restart',
      'All five lists share one file',
      'Served at localhost:3000'
    ];
    for (var si = 0; si < saveLines.length; si++) {
      saveBox.add(detailLabel(saveLines[si], { color: '#E5E7EB', fontPx: 36, canvasW: 1000, canvasH: 56, scaleX: 6.6, scaleY: 0.37, bg: false, weight: '500' }).translateY(0.50 - si * 0.38));
    }

    sc.add(makeArrowBetween(0.62, 1.75, 1.28, 1.75, M.greenWire, 0.12));
    sc.add(makeArrowBetween(0.62, -1.85, 1.28, -1.85, M.greenWire, 0.12));

    var hit = new THREE.Mesh(new THREE.BoxGeometry(18.2, 7.4, 0.8), M.hit);
    hit.name = 'database-detail';
    hit.position.set(0.2, 0, 0);
    sc.add(hit);
    return sc;
  }

  function buildPMSDetail() {
    var sc = new THREE.Group();
    sc.name = 'pms-detail';
    sc.add(gridFloor(-4.8));

    sc.add(detailLabel('PMS  ·  WHAT THE PATIENT MANAGEMENT SYSTEM CAN DO', { color: '#3ea6ff', fontPx: 44, canvasW: 1300, canvasH: 76, scaleX: 8.6, scaleY: 0.52, border: '#3ea6ff' }).translateY(4.15));

    // ── PMS core box (left) ─────────────────────────────────────────────────
    var core = detailPanel(sc, -6.2, 0, 3.6, 5.8, C.blue);
    core.add(detailLabel('PMS', { color: '#3ea6ff', fontPx: 54, canvasW: 420, canvasH: 84, scaleX: 2.4, scaleY: 0.5, border: '#3ea6ff' }).translateY(2.1));
    core.add(detailLabel('Next.js 15', { color: '#00F0FF', fontPx: 32, canvasW: 480, canvasH: 56, scaleX: 3.1, scaleY: 0.38, bg: false, weight: '500' }).translateY(1.45));
    core.add(detailLabel('localhost:3000', { color: '#00F0FF', fontPx: 32, canvasW: 480, canvasH: 56, scaleX: 3.1, scaleY: 0.38, bg: false, weight: '500' }).translateY(1.05));
    core.add(detailLabel('Patient Management', { color: '#E5E7EB', fontPx: 30, canvasW: 480, canvasH: 52, scaleX: 3.1, scaleY: 0.36, bg: false, weight: '500' }).translateY(0.25));
    core.add(detailLabel('System', { color: '#E5E7EB', fontPx: 30, canvasW: 480, canvasH: 52, scaleX: 3.1, scaleY: 0.36, bg: false, weight: '500' }).translateY(-0.1));
    core.add(detailLabel('patients · devices', { color: '#E5E7EB', fontPx: 30, canvasW: 480, canvasH: 52, scaleX: 3.1, scaleY: 0.36, bg: false, weight: '500' }).translateY(-0.95));
    core.add(detailLabel('readings · alerts', { color: '#E5E7EB', fontPx: 30, canvasW: 480, canvasH: 52, scaleX: 3.1, scaleY: 0.36, bg: false, weight: '500' }).translateY(-1.3));
    core.add(detailLabel('records', { color: '#E5E7EB', fontPx: 30, canvasW: 480, canvasH: 52, scaleX: 3.1, scaleY: 0.36, bg: false, weight: '500' }).translateY(-1.65));

    // ── Capability cards (right) ─────────────────────────────────────────────
    var caps = [
      { title: '1  ·  ADD PATIENTS', lines: ['Create a patient with name, age, gender, ward and bed', 'The first ESP32 packet also creates a patient by code'] },
      { title: '2  ·  ADD RECORDS', lines: ['Doctors add visit notes, diagnosis and history', 'Records stay attached to the patient profile'] },
      { title: '3  ·  REGISTER DEVICES', lines: ['Add an ESP32 board by device_id and assign a patient', 'Devices tab shows each board and its last_seen time'] },
      { title: '4  ·  MONITOR RESULTS', lines: ['Live vitals, ECG waveform and alert state per device', 'Monitoring refreshes every 2 s; alerts show in Alerts'] }
    ];
    var cardY = [2.55, 0.85, -0.85, -2.55];
    var linkMat = new THREE.LineBasicMaterial({ color: C.green, transparent: true, opacity: 0.8 });
    for (var k = 0; k < caps.length; k++) {
      var cy = cardY[k];
      var card = detailPanel(sc, 2.1, cy, 11.2, 1.35, C.blue);
      card.add(detailLabel(caps[k].title, { color: '#3ea6ff', fontPx: 38, canvasW: 1200, canvasH: 64, scaleX: 9.4, scaleY: 0.48, bg: false }).translateY(0.33));
      card.add(detailLabel(caps[k].lines[0], { color: '#E5E7EB', fontPx: 34, canvasW: 1500, canvasH: 56, scaleX: 10.2, scaleY: 0.36, bg: false, weight: '500' }).translateY(0.0));
      card.add(detailLabel(caps[k].lines[1], { color: '#E5E7EB', fontPx: 34, canvasW: 1500, canvasH: 56, scaleX: 10.2, scaleY: 0.36, bg: false, weight: '500' }).translateY(-0.36));
      sc.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-4.4, 0, 0),
        new THREE.Vector3(-3.5, cy, 0)
      ]), linkMat));
    }

    var hit = new THREE.Mesh(new THREE.BoxGeometry(16.6, 7.2, 0.8), M.hit);
    hit.name = 'pms-detail';
    hit.position.set(-0.2, 0, 0);
    sc.add(hit);
    return sc;
  }

  function buildMLDetail() {
    var sc = new THREE.Group();
    sc.name = 'ml-detail';
    sc.add(gridFloor(-4.8));

    sc.add(detailLabel('ML MODELS  ·  AI ANOMALY CHECK BLUEPRINT', { color: '#3ea6ff', fontPx: 48, canvasW: 1100, canvasH: 76, scaleX: 7.4, scaleY: 0.52, border: '#3ea6ff' }).translateY(4.15));

    // ── Isolation Forest panel (left) ───────────────────────────────────────
    var left = detailPanel(sc, -4.85, 0.35, 8.3, 5.7, C.blue);
    left.add(detailLabel('ISOLATION FOREST', { color: '#3ea6ff', fontPx: 42, canvasW: 900, canvasH: 68, scaleX: 5.6, scaleY: 0.46, bg: false }).translateY(2.35));
    left.add(detailLabel('200 random trees · split on random features', { color: '#00F0FF', fontPx: 32, canvasW: 960, canvasH: 56, scaleX: 6.2, scaleY: 0.36, bg: false, weight: '500' }).translateY(1.93));

    var treeLineMat = new THREE.LineBasicMaterial({ color: C.cyan, transparent: true, opacity: 0.7 });
    var addTreeSeg = function (x1, y1, x2, y2) {
      left.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(x1, y1, 0), new THREE.Vector3(x2, y2, 0)
      ]), treeLineMat));
    };
    for (var ti = -1; ti <= 1; ti++) {
      var tx = ti * 2.4;
      var root = wireBox(0.52, 0.24, 0.12, M.brightWire);
      root.position.set(tx, 1.05, 0);
      left.add(root);
      var childX = [-0.62, 0.62];
      for (var ch = 0; ch < 2; ch++) {
        var cx = tx + childX[ch];
        var child = wireBox(0.42, 0.22, 0.12, M.cyanWire);
        child.position.set(cx, 0.28, 0);
        left.add(child);
        addTreeSeg(tx, 0.93, cx, 0.39);
        var leafOff = [-0.33, 0.33];
        for (var lf = 0; lf < 2; lf++) {
          var lx = cx + leafOff[lf];
          var leaf = wireBox(0.24, 0.16, 0.1, M.cyanWire);
          leaf.position.set(lx, -0.52, 0);
          left.add(leaf);
          addTreeSeg(cx, 0.17, lx, -0.44);
        }
      }
    }
    left.add(detailLabel('Short path = higher anomaly score', { color: '#22C55E', fontPx: 34, canvasW: 900, canvasH: 54, scaleX: 5.8, scaleY: 0.36, bg: false, weight: '500' }).translateY(-1.25));
    left.add(detailLabel('Output: one anomaly score per patient', { color: '#E5E7EB', fontPx: 32, canvasW: 980, canvasH: 54, scaleX: 6.0, scaleY: 0.34, bg: false, weight: '500' }).translateY(-1.78));
    left.add(detailLabel('200 trees vote together', { color: '#00F0FF', fontPx: 30, canvasW: 800, canvasH: 50, scaleX: 5.2, scaleY: 0.32, bg: false, weight: '500' }).translateY(-2.25));

    // ── Dense Autoencoder panel (right) ─────────────────────────────────────
    var right = detailPanel(sc, 4.6, 0.35, 8.9, 5.7, C.blue);
    right.add(detailLabel('DENSE AUTOENCODER', { color: '#3ea6ff', fontPx: 42, canvasW: 900, canvasH: 68, scaleX: 5.6, scaleY: 0.46, bg: false }).translateY(2.35));
    right.add(detailLabel('35 → 24 → 12 → 24 → 35 layers', { color: '#00F0FF', fontPx: 32, canvasW: 900, canvasH: 56, scaleX: 5.8, scaleY: 0.36, bg: false, weight: '500' }).translateY(1.93));

    var layerX = [-3.1, -1.55, 0, 1.55, 3.1];
    var counts = [7, 5, 3, 5, 7];
    var centerY = 0.72;
    var nodeY = function (layer, idx) {
      return centerY + (idx - (counts[layer] - 1) / 2) * 0.26;
    };
    var connPts = [];
    for (var la = 0; la < 4; la++) {
      for (var na = 0; na < counts[la]; na++) {
        for (var nb = 0; nb < counts[la + 1]; nb++) {
          connPts.push(new THREE.Vector3(layerX[la], nodeY(la, na), 0));
          connPts.push(new THREE.Vector3(layerX[la + 1], nodeY(la + 1, nb), 0));
        }
      }
    }
    right.add(new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(connPts),
      new THREE.LineBasicMaterial({ color: C.cyan, transparent: true, opacity: 0.17 })
    ));
    var nodeGeo = new THREE.EdgesGeometry(new THREE.SphereGeometry(0.075, 6, 4));
    for (var ly = 0; ly < 5; ly++) {
      var nodeMat = ly === 2 ? M.greenWire : M.cyanWire;
      for (var ni = 0; ni < counts[ly]; ni++) {
        var node = new THREE.LineSegments(nodeGeo, nodeMat);
        node.position.set(layerX[ly], nodeY(ly, ni), 0.03);
        right.add(node);
      }
      var countColor = ly === 2 ? '#22C55E' : '#00F0FF';
      right.add(detailLabel(String(counts[ly]), { color: countColor, fontPx: 32, canvasW: 200, canvasH: 52, scaleX: 1.2, scaleY: 0.32, bg: false }).translateX(layerX[ly]).translateY(-0.58));
    }
    right.add(detailLabel('input', { color: '#E5E7EB', fontPx: 28, canvasW: 300, canvasH: 48, scaleX: 1.9, scaleY: 0.28, bg: false, weight: '500' }).translateX(layerX[0]).translateY(-0.98));
    right.add(detailLabel('latent (12)', { color: '#22C55E', fontPx: 28, canvasW: 360, canvasH: 48, scaleX: 2.2, scaleY: 0.28, bg: false, weight: '500' }).translateX(layerX[2]).translateY(-0.98));
    right.add(detailLabel('output', { color: '#E5E7EB', fontPx: 28, canvasW: 300, canvasH: 48, scaleX: 1.9, scaleY: 0.28, bg: false, weight: '500' }).translateX(layerX[4]).translateY(-0.98));
    right.add(detailLabel('Compresses 35 → 12, then rebuilds 35', { color: '#E5E7EB', fontPx: 32, canvasW: 1000, canvasH: 54, scaleX: 6.0, scaleY: 0.34, bg: false, weight: '500' }).translateY(-1.48));
    right.add(detailLabel('High rebuild error = unusual', { color: '#22C55E', fontPx: 34, canvasW: 900, canvasH: 54, scaleX: 5.8, scaleY: 0.36, bg: false, weight: '500' }).translateY(-1.95));

    // ── Shared I/O strip (bottom) ───────────────────────────────────────────
    var strip = detailPanel(sc, -0.1, -3.1, 16.0, 1.15, C.green);
    strip.add(detailLabel('35 static fields  →  Isolation Forest + Autoencoder  →  AI card', { color: '#22C55E', fontPx: 34, canvasW: 1600, canvasH: 56, scaleX: 14.4, scaleY: 0.42, bg: false }).translateY(0.22));
    strip.add(detailLabel('AI flagged / No flag / Limited  →  Flag in Alerts adds one ai_anomaly alert', { color: '#E5E7EB', fontPx: 30, canvasW: 1750, canvasH: 56, scaleX: 14.8, scaleY: 0.38, bg: false, weight: '500' }).translateY(-0.2));

    var hit = new THREE.Mesh(new THREE.BoxGeometry(18.2, 7.8, 0.8), M.hit);
    hit.name = 'ml-detail';
    hit.position.set(0, 0.1, 0);
    sc.add(hit);
    return sc;
  }

  function buildAdmin() {
    var sc = new THREE.Group();
    sc.name = 'adm';

    sc.add(gridFloor(-3.5));

    // ── WiFi Signal — LEFT of admin screen ──────────────────────────────────
    var wifiSw = createWiFiGroup('wifi-admin-sw');
    wifiSw.position.set(-7.5, 0.5, 0);
    sc.add(wifiSw);

    var wifiSwLabel = labelSpriteSmall('CLICK ON THE WIFI TO VIEW HARDWARE', '#22C55E', 33);
    wifiSwLabel.position.set(-7.5, -0.5, 0);
    wifiSwLabel.scale.set(3.0, 1, 1);
    wifiSwLabel.userData.isStatic = true;
    sc.add(wifiSwLabel);

    // ── Admin screen (same screen icon as PMS, admin dashboard content) ─────
    var adminGrp = new THREE.Group();
    adminGrp.name = 'admin-screen';
    adminGrp.position.set(0, 1.5, 0);
    var frame = wireBox(5.0, 3.2, 0.2, M.brightWire);
    adminGrp.add(frame);
    var screenGeo = new THREE.PlaneGeometry(4.7, 2.9);
    var screenMat = new THREE.MeshBasicMaterial({ map: createAdminScreenTexture() });
    var screen = new THREE.Mesh(screenGeo, screenMat);
    screen.position.z = 0.11;
    adminGrp.add(screen);
    adminGrp.add(new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(0.15, 1.0, 0.2)), M.blueWire
    ).translateY(-2.1));
    adminGrp.add(new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(2.0, 0.06, 0.3)), M.blueWire
    ).translateY(-2.65));
    var adminHit = new THREE.Mesh(new THREE.BoxGeometry(5.5, 3.7, 0.9), M.hit);
    adminHit.name = 'admin-hit';
    adminGrp.add(adminHit);
    sc.add(adminGrp);
    sc.add(labelSpriteSmall('ADMIN', '#EF4444', 70).translateX(0).translateY(4.2));
    var adminLabelHit = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.1, 0.7), M.hit);
    adminLabelHit.name = 'admin-hit';
    adminLabelHit.position.set(0, 4.2, 0);
    sc.add(adminLabelHit);

    // green arrow WiFi → admin screen
    var wifiToAdmin = makeArrowBetween(-5.0, 0.8, -2.8, 0.8, M.greenWire, 0.18);
    wifiToAdmin.userData.isStatic = true;
    sc.add(wifiToAdmin);

    // ── Bio-Medical Engineer stickman (right, same icon as doctor) ──────────
    var engineer = stickman(M.blueWire, M.blueWire);
    engineer.position.set(6.5, 0.5, 0);
    sc.add(engineer);
    var engineerLabel = labelSpriteSmall('BIO-MEDICAL ENGINEER', '#EF4444', 38);
    engineerLabel.position.set(6.5, 3.2, 0);
    engineerLabel.scale.set(4.4, 1.0, 1);
    sc.add(engineerLabel);

    // bidirectional arrows engineer ↔ admin screen
    var arrowE2S = arrow(2.0, M.greenWire);
    arrowE2S.position.set(4.0, 1.0, 0);
    arrowE2S.userData.isStatic = true;
    sc.add(arrowE2S);
    var arrowS2E = arrow(2.0, M.greenWire);
    arrowS2E.rotation.z = Math.PI;
    arrowS2E.position.set(4.0, 0.2, 0);
    arrowS2E.userData.isStatic = true;
    sc.add(arrowS2E);
    var engineerArrowLabel = labelSpriteSmall('CHECKS DEVICES', '#22C55E', 60);
    engineerArrowLabel.position.set(5.25, -1.0, 0);
    engineerArrowLabel.scale.set(2.4, 0.6, 1);
    sc.add(engineerArrowLabel);

    return sc;
  }

  function buildAdminDetail() {
    var sc = new THREE.Group();
    sc.name = 'admin-detail';
    sc.add(gridFloor(-4.8));

    sc.add(detailLabel('ADMIN DASHBOARD  ·  WHAT THE BIO-MEDICAL ENGINEER CAN DO', {
      color: '#3ea6ff', fontPx: 40, canvasW: 2000, canvasH: 76, scaleX: 11.2, scaleY: 11.2 * (76 / 2000), border: '#3ea6ff'
    }).translateY(4.2));

    var panelY = 0.25;
    var panelW = 5.7;
    var panelH = 5.7;

    function panelText(parent, text, x, y, width, color, px, weight, cw) {
      var canvasW = cw || 800;
      var canvasH = 56;
      var w = width || 4.8;
      var sp = detailLabel(text, {
        color: color || '#E5E7EB',
        fontPx: px || 34,
        canvasW: canvasW,
        canvasH: canvasH,
        scaleX: w,
        scaleY: w * (canvasH / canvasW),
        bg: false,
        weight: weight || '500'
      });
      sp.position.set(x || 0, y, 0.18);
      parent.add(sp);
      return sp;
    }

    // ── Panel 1: Save & publish the doctor IP ────────────────────────────────
    var ip = detailPanel(sc, -6.15, panelY, panelW, panelH, C.blue);
    panelText(ip, '1  ·  SAVE & PUBLISH DOCTOR IP', 0, 2.38, 5.2, '#3ea6ff', 38, 'bold');

    var ipForm1 = wireBox(4.9, 0.52, 0.12, M.cyanWire);
    ipForm1.position.set(0, 1.72, 0);
    ip.add(ipForm1);
    panelText(ip, 'Doctor Frontend IP: 192.168.1.50', 0, 1.72, 4.6, '#E5E7EB', 40);

    var ipForm2 = wireBox(4.9, 0.52, 0.12, M.cyanWire);
    ipForm2.position.set(0, 1.10, 0);
    ip.add(ipForm2);
    panelText(ip, 'Port: 3000', 0, 1.10, 4.6, '#E5E7EB', 40);

    var ipBtn = wireBox(4.9, 0.52, 0.12, M.greenWire);
    ipBtn.position.set(0, 0.48, 0);
    ip.add(ipBtn);
    panelText(ip, 'SAVE & PUSH TO ESP32', 0, 0.48, 4.6, '#22C55E', 40, 'bold');

    ip.add(arrowVertical(0.36, M.greenWire, 0.09).translateY(0.02));

    var ipAck = wireBox(4.9, 1.06, 0.12, M.blueWire);
    ipAck.position.set(0, -0.86, 0);
    ip.add(ipAck);
    panelText(ip, 'Gateway ACK adds doctor_endpoint', 0, -0.68, 4.5, '#E5E7EB', 40);
    panelText(ip, 'http://192.168.1.50:3000', 0, -1.06, 4.5, '#00F0FF', 40, 'bold');

    ip.add(arrowVertical(0.22, M.greenWire, 0.08).translateY(-1.50));

    var ipFlash = wireBox(4.9, 0.56, 0.12, M.blueWire);
    ipFlash.position.set(0, -2.08, 0);
    ip.add(ipFlash);
    panelText(ip, 'ESP32 saves the URL in flash', 0, -2.08, 4.5, '#E5E7EB', 29);

    panelText(ip, 'Each packet goes to gateway + doctor', 0, -2.60, 4.8, '#22C55E', 26, 'bold');

    // ── Panel 2: Monitor the device ──────────────────────────────────────────
    var dev = detailPanel(sc, 0, panelY, panelW, panelH, C.blue);
    panelText(dev, '2  ·  MONITOR THE DEVICE', 0, 2.38, 5.2, '#3ea6ff', 38, 'bold');

    var devBox = wireBox(4.9, 0.56, 0.12, M.cyanWire);
    devBox.position.set(0, 1.72, 0);
    dev.add(devBox);
    panelText(dev, 'ESP32-S3 · ADC 250 Hz · Wi-Fi', 0, 1.72, 4.5, '#E5E7EB', 29);

    var vitalDefs = [
      { x: -1.66, text: 'ECG 72 BPM', color: '#22C55E' },
      { x: 0,     text: 'SpO2 97 %', color: '#00F0FF' },
      { x: 1.66,  text: 'Pulse 78',  color: '#a855f7' }
    ];
    for (var vi = 0; vi < vitalDefs.length; vi++) {
      var vb = wireBox(1.52, 0.78, 0.12, M.blueWire);
      vb.position.set(vitalDefs[vi].x, 0.95, 0);
      dev.add(vb);
      panelText(dev, vitalDefs[vi].text, vitalDefs[vi].x, 0.95, 1.36, vitalDefs[vi].color, 50, 'bold', 300);
    }

    dev.add(arrowVertical(0.30, M.greenWire, 0.09).translateY(0.28));

    var monDefs = [
      { y: -0.30, text: 'Every 500 ms: POST telemetry' },
      { y: -0.96, text: 'Contact: leads, finger, buffer count' },
      { y: -1.62, text: 'Badge: ONLINE when packets arrive' }
    ];
    for (var mi = 0; mi < monDefs.length; mi++) {
      var mb = wireBox(4.9, 0.54, 0.12, M.blueWire);
      mb.position.set(0, monDefs[mi].y, 0);
      dev.add(mb);
      panelText(dev, monDefs[mi].text, 0, monDefs[mi].y, 4.6, '#E5E7EB', 40);
    }
    panelText(dev, 'Live vitals · ECG trace · request table', 0, -2.28, 4.8, '#22C55E', 27, 'bold');

    // ── Panel 3: LFNS system ─────────────────────────────────────────────────
    var lfns = detailPanel(sc, 6.15, panelY, panelW, panelH, C.blue);
    panelText(lfns, '3  ·  LFNS FOG SELECTION', 0, 2.38, 5.2, '#3ea6ff', 38, 'bold');

    var lfTop = wireBox(4.9, 0.56, 0.12, M.cyanWire);
    lfTop.position.set(0, 1.72, 0);
    lfns.add(lfTop);
    panelText(lfns, 'Gateway runs LFNS on every packet', 0, 1.72, 4.5, '#E5E7EB', 40);

    lfns.add(arrowVertical(0.30, M.greenWire, 0.09).translateY(1.23));

    var nodeDefs = [
      { x: -1.845, id: 'F1', color: '#E5E7EB' },
      { x: -0.615, id: 'F2', color: '#E5E7EB' },
      { x: 0.615,  id: 'F3', color: '#22C55E' },
      { x: 1.845,  id: 'F4', color: '#E5E7EB' }
    ];
    for (var fi = 0; fi < nodeDefs.length; fi++) {
      var nb = wireBox(1.13, 0.72, 0.12, fi === 2 ? M.greenWire : M.blueWire);
      nb.position.set(nodeDefs[fi].x, 0.55, 0);
      lfns.add(nb);
      panelText(lfns, nodeDefs[fi].id, nodeDefs[fi].x, 0.55, 1.0, nodeDefs[fi].color, 50, 'bold', 180);
    }
    panelText(lfns, 'F1 Ward · F2 Tablet · F3 Clinic · F4 Hospital', 0, -0.08, 4.8, '#00F0FF', 27, 'bold');
    panelText(lfns, 'Estimate = network + queue + processing', 0, -0.56, 4.8, '#22C55E', 30, 'bold');
    panelText(lfns, 'Filter: connected, allowed, task, RAM', 0, -1.04, 4.8, '#E5E7EB', 30);
    panelText(lfns, 'Pick lowest estimate: F3 Clinic Server', 0, -1.52, 4.8, '#E5E7EB', 30);
    panelText(lfns, 'Feedback updates queue and RTT average', 0, -2.06, 4.8, '#22C55E', 28, 'bold');
    panelText(lfns, 'Worked example: LFNS 55 ms vs Nearest 145 ms', 0, -2.58, 4.8, '#E5E7EB', 28);

    // ── Click targets: one per visualization ─────────────────────────────────
    var hitX = [-6.15, 0, 6.15];
    var hitNames = ['admin-ip-hit', 'admin-device-hit', 'admin-lfns-hit'];
    for (var hi = 0; hi < hitX.length; hi++) {
      var hbox = new THREE.Mesh(new THREE.BoxGeometry(panelW + 0.15, panelH + 0.1, 0.6), M.hit);
      hbox.name = hitNames[hi];
      hbox.position.set(hitX[hi], panelY, 0.4);
      sc.add(hbox);
    }
    return sc;
  }

  function init() {
    var canvas = document.getElementById('cviz-canvas');
    if (!canvas) return;

    var container = document.getElementById('cviz-container');
    var w = container.clientWidth;
    var h = container.clientHeight;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050810);

    camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 200);
    camera.position.set(0, 6, 18);
    camera.lookAt(0, 0, 0);

    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h, false);

    controls = new THREE.OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 6;
    controls.maxDistance = 35;
    controls.maxPolarAngle = Math.PI * 0.82;
    controls.minPolarAngle = Math.PI * 0.1;
    controls.autoRotate = false;
    controls.zoomSpeed = 0; // we handle zoom for focal-point behavior
    controls.enabled = false;

    raycaster = new THREE.Raycaster();
    mouse = new THREE.Vector2();

    scene.add(buildHardware());

    // Events
    canvas.addEventListener('pointerdown', onPointerDown, { passive: true });
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointermove', onPointerMove, { passive: true });
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('touchstart', onTouchStart, { passive: true });
    canvas.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('resize', onResize, { passive: true });

    var sensorClose = document.getElementById('cviz-sensor-close');
    if (sensorClose) sensorClose.addEventListener('click', hideSensorPanel);

    var btn = document.getElementById('cviz-back');
    if (btn) btn.addEventListener('click', function () {
      if (transitioning) return;
      if (view === 'adminscreen') { goTo('admin'); return; }
      if (view === 'database' || view === 'pms' || view === 'ml') { goTo('software'); return; }
      goTo('hardware');
    });

    var dragBtn = document.getElementById('cviz-drag-btn');
    if (dragBtn) dragBtn.addEventListener('click', toggleDragMode);

    var fsBtn = document.getElementById('cviz-fullscreen-btn');
    if (fsBtn) fsBtn.addEventListener('click', exitDragMode);

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && dragMode) exitDragMode();
    });

    animate();
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  ANIMATION LOOP
  // ═══════════════════════════════════════════════════════════════════════════

  function animate() {
    requestAnimationFrame(animate);
    if (document.hidden) return;

    var t = performance.now() * 0.001;

    // ── Continuous 360° auto-rotate when not in drag mode ───────────────────
    if (!dragMode && !transitioning && view !== 'patient' && view !== 'esp32' && view !== 'database' && view !== 'pms' && view !== 'ml' && view !== 'adminscreen') {
      autoRotateAngle += 0.004; // ~0.23° per frame, full rotation in ~26s
      var dist = 18;
      var camY = 6;
      camera.position.set(
        Math.sin(autoRotateAngle) * dist,
        camY,
        Math.cos(autoRotateAngle) * dist
      );
      camera.lookAt(0, 0, 0);
    }

    // ── Smooth zoom interpolation ───────────────────────────────────────────
    if (zoomTarget) {
      camera.position.lerp(zoomTarget, 0.12);
      if (camera.position.distanceTo(zoomTarget) < 0.05) {
        zoomTarget = null;
      }
    }

    // ── Orbiting sensors + arrows + patient rotation in hardware view ───────
    if (view === 'hardware') {
      var sensorPositions = [];

      scene.traverse(function (o) {
        if (o.userData && o.userData.orbit) {
          var sAngle = t * o.userData.speed + o.userData.offset;
          var r = o.userData.radius;
          var h = o.userData.height;
          // Vertical orbit (XY plane) — like a 2D solar system side-view
          o.position.set(
            -2 + Math.cos(sAngle) * r,
            Math.sin(sAngle) * r,
            0
          );
          sensorPositions.push({ pos: o.position.clone(), angle: sAngle });
        }
      });

      // Patient rotates continuously co-centric with component orbit
      var patient = null;
      scene.traverse(function (o) { if (o.name === 'patient') patient = o; });
      if (patient) {
        patient.rotation.y = t * 0.25;
      }

      // Update arrows: patient center → each sensor position (vertical orbit)
      var arrowHolder = null;
      scene.traverse(function (o) { if (o.name === 'arrowHolder') arrowHolder = o; });
      if (arrowHolder) {
        for (var ai = 0; ai < arrowHolder.children.length; ai++) {
          var ph = arrowHolder.children[ai];
          var idx = ph.userData.arrowIndex;
          if (idx < sensorPositions.length) {
            var sPos = sensorPositions[idx].pos;
            while (ph.children.length > 0) ph.remove(ph.children[0]);
            // Arrow: tail starts 1.5 units from patient center toward sensor
            var dx = sPos.x - (-2);
            var dy = sPos.y - 0;
            var dist = Math.sqrt(dx * dx + dy * dy) || 1;
            var sx = -2 + (dx / dist) * 2;
            var sy = 0 + (dy / dist) * 2;
            var newArrow = makeArrowBetween(sx, sy, sPos.x, sPos.y, M.greenWire, 0.16);
            ph.add(newArrow);
          }
        }
      }
    }

    // ── Pulsing WiFi arcs (both views) ──────────────────────────────────────
    scene.traverse(function (o) {
      if (o.userData && o.userData.pulse) {
        var s = 0.85 + Math.sin(t * 3.5 + o.userData.idx * 1.2) * 0.18;
        o.scale.set(s, s, s);
      }
    });

    // ── Camera transition ────────────────────────────────────────────────────
    if (transition) {
      var elapsed = performance.now() - transition.startTime;
      var t01 = Math.min(elapsed / (transition.duration || DURATION), 1);
      if (t01 >= 1) {
        camera.position.copy(transition.to.pos);
        camera.lookAt(transition.to.look);
        var doneFn = transition.onDone;
        transition = null;
        transitioning = false;
        autoRotateAngle = Math.atan2(camera.position.x, camera.position.z);
        if (doneFn) doneFn();
        if (!transitioning) {
          if (dragMode) {
            controls.target.set(0, 0, 0);
            controls.update();
            controls.enabled = true;
          }
          var hc = document.getElementById('cviz-container');
          if (hc) hc.style.cursor = 'default';
          hideInfo();
        }
      } else {
        var e = easeInOutCubic(t01);
        camera.position.lerpVectors(transition.from.pos, transition.to.pos, e);
        var lk = new THREE.Vector3().lerpVectors(transition.from.look, transition.to.look, e);
        camera.lookAt(lk);
      }
    }

    if (controls.enabled) controls.update();
    renderer.render(scene, camera);
  }

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  SCENE TRANSITION
  // ═══════════════════════════════════════════════════════════════════════════

  function zoomIntoPatient() {
    if (transitioning || view !== 'hardware') return;
    transitioning = true;
    controls.enabled = false;
    zoomTarget = null;
    hideInfo();

    var hc = document.getElementById('cviz-container');
    if (hc) hc.style.cursor = 'wait';

    var patientPos = new THREE.Vector3(-2, 1.15, 0);
    var fromPos = camera.position.clone();
    var offset = new THREE.Vector3().subVectors(fromPos, patientPos);
    offset.y = Math.max(offset.y * 0.35, 1.2);
    if (offset.length() < 0.01) offset.set(0, 1.5, 7);
    offset.normalize().multiplyScalar(6.5);

    transition = {
      from: { pos: fromPos, look: new THREE.Vector3(0, 0, 0) },
      to:   { pos: patientPos.clone().add(offset), look: patientPos },
      startTime: performance.now(),
      duration: 950,
      onDone: openPatientDetail
    };
  }

  function openPatientDetail() {
    if (view !== 'hardware') return;

    var cur = scene.children[0];
    if (cur) { cur.visible = false; scene.remove(cur); }
    scene.add(buildPatientDetail());

    view = 'patient';
    transitioning = true;
    controls.enabled = false;
    zoomTarget = null;
    hideInfo();
    hideSensorPanel();

    var btn = document.getElementById('cviz-back');
    if (btn) btn.classList.add('visible');

    var hint = document.getElementById('cviz-hint');
    if (hint) hint.style.display = 'none';
    var pHint = document.getElementById('cviz-patient-hint');
    if (pHint) pHint.classList.add('visible');
    var eHint = document.getElementById('cviz-esp32-hint');
    if (eHint) eHint.classList.remove('visible');

    var hc = document.getElementById('cviz-container');
    if (hc) hc.style.cursor = 'wait';

    var aspect = camera.aspect || 1.5;
    var detailDist = Math.max(16.5, 9.8 / (Math.tan(Math.PI / 8) * aspect));

    transition = {
      from: { pos: camera.position.clone(), look: new THREE.Vector3(-2, 1.15, 0) },
      to:   { pos: new THREE.Vector3(0, 1.3, detailDist), look: new THREE.Vector3(0, 0, 0) },
      startTime: performance.now(),
      duration: 1100
    };
  }

  function zoomIntoESP32() {
    if (transitioning || view !== 'hardware') return;
    transitioning = true;
    controls.enabled = false;
    zoomTarget = null;
    hideInfo();

    var hc = document.getElementById('cviz-container');
    if (hc) hc.style.cursor = 'wait';

    var espPos = new THREE.Vector3(7.7, 0.75, 0);
    var fromPos = camera.position.clone();
    var offset = new THREE.Vector3().subVectors(fromPos, espPos);
    offset.y = Math.max(offset.y * 0.35, 1.2);
    if (offset.length() < 0.01) offset.set(0, 1.5, 7);
    offset.normalize().multiplyScalar(5.5);

    transition = {
      from: { pos: fromPos, look: new THREE.Vector3(0, 0, 0) },
      to:   { pos: espPos.clone().add(offset), look: espPos },
      startTime: performance.now(),
      duration: 950,
      onDone: openESP32Detail
    };
  }

  function openESP32Detail() {
    if (view !== 'hardware') return;

    var cur = scene.children[0];
    if (cur) { cur.visible = false; scene.remove(cur); }
    scene.add(buildESP32Detail());

    view = 'esp32';
    transitioning = true;
    controls.enabled = false;
    zoomTarget = null;
    hideInfo();
    hideSensorPanel();

    var btn = document.getElementById('cviz-back');
    if (btn) btn.classList.add('visible');

    var hint = document.getElementById('cviz-hint');
    if (hint) hint.style.display = 'none';
    var pHint = document.getElementById('cviz-patient-hint');
    if (pHint) pHint.classList.remove('visible');
    var eHint = document.getElementById('cviz-esp32-hint');
    if (eHint) eHint.classList.add('visible');

    var hc = document.getElementById('cviz-container');
    if (hc) hc.style.cursor = 'wait';

    var aspect = camera.aspect || 1.5;
    var detailDist = Math.max(16.5, 7.6 / (Math.tan(Math.PI / 8) * aspect));

    transition = {
      from: { pos: camera.position.clone(), look: new THREE.Vector3(7.7, 0.75, 0) },
      to:   { pos: new THREE.Vector3(0, 1.0, detailDist), look: new THREE.Vector3(0, -0.1, 0) },
      startTime: performance.now(),
      duration: 1100
    };
  }

  var softwareFocus = new THREE.Vector3(-6, 0.9, 0);

  function zoomIntoSoftware(which) {
    if (transitioning || (view !== 'software' && view !== 'admin')) return;
    transitioning = true;
    controls.enabled = false;
    zoomTarget = null;
    hideInfo();

    var hc = document.getElementById('cviz-container');
    if (hc) hc.style.cursor = 'wait';

    var focus = which === 'database'
      ? new THREE.Vector3(-6, 0.9, 0)
      : which === 'pms'
        ? new THREE.Vector3(0, 1.8, 0)
        : new THREE.Vector3(-1.5, -2.3, 0);
    if (which === 'adminscreen') focus.set(0, 1.8, 0);
    softwareFocus.copy(focus);

    var fromPos = camera.position.clone();
    var offset = new THREE.Vector3().subVectors(fromPos, focus);
    offset.y = Math.max(offset.y * 0.35, 1.2);
    if (offset.length() < 0.01) offset.set(0, 1.5, 7);
    offset.normalize().multiplyScalar(which === 'database' ? 5.5 : 6.0);

    transition = {
      from: { pos: fromPos, look: new THREE.Vector3(0, 0, 0) },
      to:   { pos: focus.clone().add(offset), look: focus },
      startTime: performance.now(),
      duration: 950,
      onDone: function () { openSoftwareDetail(which); }
    };
  }

  function openSoftwareDetail(which) {
    if (view !== 'software' && view !== 'admin') return;

    var cur = scene.children[0];
    if (cur) { cur.visible = false; scene.remove(cur); }
    if (which === 'database') scene.add(buildDatabaseDetail());
    else if (which === 'pms') scene.add(buildPMSDetail());
    else if (which === 'adminscreen') scene.add(buildAdminDetail());
    else scene.add(buildMLDetail());

    view = which;
    transitioning = true;
    controls.enabled = false;
    zoomTarget = null;
    hideInfo();
    hideSensorPanel();

    var btn = document.getElementById('cviz-back');
    if (btn) btn.classList.add('visible');
    setBackLabel(which === 'adminscreen' ? 'Back to Admin' : 'Back to Software');

    var hint = document.getElementById('cviz-hint');
    if (hint) hint.style.display = 'none';
    var pHint = document.getElementById('cviz-patient-hint');
    if (pHint) pHint.classList.remove('visible');
    var eHint = document.getElementById('cviz-esp32-hint');
    if (eHint) eHint.classList.remove('visible');
    setUiHint(which === 'database'
      ? 'Click the JSON diagram to see how the database stores data'
      : which === 'pms'
        ? 'Click the PMS diagram to see what the PMS can do'
        : which === 'adminscreen'
          ? 'Click a diagram to see how the admin task works'
          : 'Click the models diagram to see how the AI check works');

    var hc = document.getElementById('cviz-container');
    if (hc) hc.style.cursor = 'wait';

    var aspect = camera.aspect || 1.5;
    var detailDist = Math.max(16.5, 7.5 / (Math.tan(Math.PI / 8) * aspect));

    transition = {
      from: { pos: camera.position.clone(), look: softwareFocus.clone() },
      to:   { pos: new THREE.Vector3(0, 1.0, detailDist), look: new THREE.Vector3(0, -0.05, 0) },
      startTime: performance.now(),
      duration: 1100
    };
  }

  function goTo(target) {
    if (transitioning || view === target) return;
    transitioning = true;
    controls.enabled = false;
    zoomTarget = null;

    var fromPos = new THREE.Vector3().copy(camera.position);
    var fromLook = new THREE.Vector3(0, 0, 0);

    var cur = scene.children[0];
    if (cur) { cur.visible = false; scene.remove(cur); }

    scene.add(target === 'software' ? buildSoftware() : target === 'admin' ? buildAdmin() : buildHardware());
    view = target;

    var btn = document.getElementById('cviz-back');
    if (btn) btn.classList.toggle('visible', view !== 'hardware');
    setBackLabel('Back to Hardware');

    var hint = document.getElementById('cviz-hint');
    if (hint) hint.style.display = view === 'hardware' ? '' : 'none';

    var pHint = document.getElementById('cviz-patient-hint');
    if (pHint) pHint.classList.toggle('visible', view === 'patient');
    var eHint = document.getElementById('cviz-esp32-hint');
    if (eHint) eHint.classList.toggle('visible', view === 'esp32');
    setUiHint(view === 'software' ? 'Click the database, PMS screen, or ML models for details' : view === 'admin' ? 'Click the admin screen for details' : '');
    hideSensorPanel();

    var hc = document.getElementById('cviz-container');
    if (hc) hc.style.cursor = 'wait';

    transition = {
      from: { pos: fromPos, look: fromLook },
      to:   { pos: new THREE.Vector3().fromArray(cameraBase.pos), look: new THREE.Vector3().fromArray(cameraBase.look) },
      startTime: performance.now()
    };
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  DRAG MODE TOGGLE
  // ═══════════════════════════════════════════════════════════════════════════

  function toggleDragMode() {
    if (dragMode) {
      exitDragMode();
    } else {
      enterDragMode();
    }
  }

  function enterDragMode() {
    dragMode = true;
    var container = document.getElementById('cviz-container');
    var dragBtn = document.getElementById('cviz-drag-btn');
    var fsBtn = document.getElementById('cviz-fullscreen-btn');

    if (container) container.classList.add('cviz-fullscreen');
    if (dragBtn) { dragBtn.classList.add('active'); dragBtn.style.display = 'none'; }
    if (fsBtn) fsBtn.classList.add('visible');

    controls.target.set(0, 0, 0);
    controls.enabled = true;
    onResize();
  }

  function exitDragMode() {
    dragMode = false;
    var container = document.getElementById('cviz-container');
    var dragBtn = document.getElementById('cviz-drag-btn');
    var fsBtn = document.getElementById('cviz-fullscreen-btn');

    if (container) container.classList.remove('cviz-fullscreen');
    if (dragBtn) { dragBtn.classList.remove('active'); dragBtn.style.display = ''; }
    if (fsBtn) fsBtn.classList.remove('visible');

    controls.enabled = false;
    autoRotateAngle = Math.atan2(camera.position.x, camera.position.z);
    zoomTarget = null;
    onResize();
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  FOCAL-POINT ZOOM (scroll wheel)
  // ═══════════════════════════════════════════════════════════════════════════

  function onWheel(e) {
    if (!dragMode || transitioning) return;
    e.preventDefault();
    e.stopPropagation();

    var canvas = renderer.domElement;
    var rect = canvas.getBoundingClientRect();
    var mouseX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    var mouseY = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    // Raycast to find focal point
    var focalMouse = new THREE.Vector2(mouseX, mouseY);
    raycaster.setFromCamera(focalMouse, camera);
    var hits = raycaster.intersectObjects(scene.children, true);
    var focalPoint = hits.length > 0 ? hits[0].point.clone() : new THREE.Vector3(0, 0, 0);

    // Zoom factor
    var zoomFactor = e.deltaY > 0 ? 1.06 : 1 / 1.06;
    var currentDist = camera.position.distanceTo(focalPoint);
    var newDist = currentDist * zoomFactor;
    newDist = Math.max(controls.minDistance, Math.min(controls.maxDistance, newDist));

    // Compute target camera position along the line focalPoint→camera
    var dir = new THREE.Vector3().subVectors(camera.position, focalPoint).normalize();
    var targetPos = focalPoint.clone().add(dir.multiplyScalar(newDist));

    // Set target for smooth interpolation
    zoomTarget = targetPos;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  PINCH-TO-ZOOM (mobile)
  // ═══════════════════════════════════════════════════════════════════════════

  var pinchStartDist = 0;

  function onTouchStart(e) {
    if (!dragMode || transitioning) return;
    if (e.touches.length === 2) {
      var dx = e.touches[0].clientX - e.touches[1].clientX;
      var dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartDist = Math.sqrt(dx * dx + dy * dy);
    }
  }

  function onTouchMove(e) {
    if (!dragMode || transitioning) return;
    if (e.touches.length === 2) {
      e.preventDefault();
      var dx = e.touches[0].clientX - e.touches[1].clientX;
      var dy = e.touches[0].clientY - e.touches[1].clientY;
      var dist = Math.sqrt(dx * dx + dy * dy);
      if (pinchStartDist > 0) {
        var scaleFactor = pinchStartDist / dist;
        var midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        var midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;

        var canvas = renderer.domElement;
        var rect = canvas.getBoundingClientRect();
        var touchMouse = new THREE.Vector2(
          ((midX - rect.left) / rect.width) * 2 - 1,
          -((midY - rect.top) / rect.height) * 2 + 1
        );
        raycaster.setFromCamera(touchMouse, camera);
        var hits = raycaster.intersectObjects(scene.children, true);
        var focalPoint = hits.length > 0 ? hits[0].point.clone() : new THREE.Vector3(0, 0, 0);

        var currentDist = camera.position.distanceTo(focalPoint);
        var newDist = currentDist * scaleFactor;
        newDist = Math.max(controls.minDistance, Math.min(controls.maxDistance, newDist));

        var dir = new THREE.Vector3().subVectors(camera.position, focalPoint).normalize();
        zoomTarget = focalPoint.clone().add(dir.multiplyScalar(newDist));
        pinchStartDist = dist;
      }
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  POINTER / HOVER / CLICK
  // ═══════════════════════════════════════════════════════════════════════════

  var infoData = {
    wifi:      { title: 'WiFi Link',              desc: 'The ESP32 streams captured vital signs over the hospital LAN to the Patient Management System in real time.' },
    'wifi-sw': { title: 'WiFi Link',              desc: 'Receiving vital signs from the ESP32 on the hardware side. Click to return to hardware view.' },
    database:  { title: 'Database',               desc: 'All incoming ECG, SpO\u2082, and NIBP readings are stored for historical analysis and model training.' },
    esp32:     { title: 'ESP32 Microcontroller',  desc: 'The ESP32 captures sensor data, processes it locally, and transmits it over WiFi to the hospital network.' },
  };

  function onPointerDown(e) {
    if (e.button !== 0) return;
    clickStart.x = e.clientX;
    clickStart.y = e.clientY;
  }

  function onPointerUp(e) {
    if (e.button !== 0) return;
    if (transitioning) return;
    var dx = e.clientX - clickStart.x;
    var dy = e.clientY - clickStart.y;
    if (Math.sqrt(dx * dx + dy * dy) > 8) return;

    var canvas = renderer.domElement;
    var rect = canvas.getBoundingClientRect();
    mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(mouse, camera);
    var hits = raycaster.intersectObjects(scene.children, true);

    for (var i = 0; i < hits.length; i++) {
      var name = hits[i].object.name;
      var parentName = hits[i].object.parent ? hits[i].object.parent.name : '';
      if ((name === 'patient-hit' || parentName === 'patient') && view === 'hardware') {
        zoomIntoPatient();
        return;
      }
      // WiFi clicks work in BOTH modes and preserve drag mode
      if (name === 'wifi' && view === 'hardware') {
        goTo('software');
        return;
      }
      if (name === 'wifi-admin' && view === 'hardware') {
        goTo('admin');
        return;
      }
      if (name === 'wifi-admin-sw' && view === 'admin') {
        goTo('hardware');
        return;
      }
      if (name === 'wifi-sw' && view === 'software') {
        goTo('hardware');
        return;
      }
      if ((name === 'database-hit' || parentName === 'database') && view === 'software') {
        zoomIntoSoftware('database');
        return;
      }
      if ((name === 'pms-hit' || parentName === 'pms') && view === 'software') {
        zoomIntoSoftware('pms');
        return;
      }
      if ((name === 'admin-hit' || parentName === 'admin-screen') && view === 'admin') {
        zoomIntoSoftware('adminscreen');
        return;
      }
      if (name === 'ml-hit' && view === 'software') {
        zoomIntoSoftware('ml');
        return;
      }
      if ((name === 'esp32-hit' || parentName === 'esp32') && view === 'hardware') {
        zoomIntoESP32();
        return;
      }
      if (name === 'sensor-ecg' && view === 'patient') { showSensorPanel('ecg'); return; }
      if (name === 'sensor-spo2' && view === 'patient') { showSensorPanel('spo2'); return; }
      if (name === 'esp32-blueprint' && view === 'esp32') { showSensorPanel('esp32'); return; }
      if (name === 'database-detail' && view === 'database') { showSensorPanel('database'); return; }
      if (name === 'pms-detail' && view === 'pms') { showSensorPanel('pms'); return; }
      if (name === 'ml-detail' && view === 'ml') { showSensorPanel('ml'); return; }
      if (name === 'admin-ip-hit' && view === 'adminscreen') { showSensorPanel('adminIp'); return; }
      if (name === 'admin-device-hit' && view === 'adminscreen') { showSensorPanel('adminDevice'); return; }
      if (name === 'admin-lfns-hit' && view === 'adminscreen') { showSensorPanel('adminLfns'); return; }
    }
    hideInfo();
    if (view === 'patient' || view === 'esp32' || view === 'database' || view === 'pms' || view === 'ml' || view === 'adminscreen') hideSensorPanel();
  }

  function onPointerMove(e) {
    if (transitioning) return;
    var canvas = renderer.domElement;
    var rect = canvas.getBoundingClientRect();
    mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(mouse, camera);
    var hits = raycaster.intersectObjects(scene.children, true);

    var hoveringWifi = false;
    var hoveringClickable = false;
    for (var i = 0; i < hits.length; i++) {
      var n = hits[i].object.name;
      var pn = hits[i].object.parent ? hits[i].object.parent.name : '';
      if (n === 'wifi' || n === 'wifi-sw' || n === 'wifi-admin' || n === 'wifi-admin-sw') { hoveringWifi = true; hoveringClickable = true; }
      if (view === 'hardware' && (n === 'patient-hit' || pn === 'patient')) hoveringClickable = true;
      if (view === 'hardware' && (n === 'esp32-hit' || pn === 'esp32')) hoveringClickable = true;
      if (view === 'esp32' && n === 'esp32-blueprint') hoveringClickable = true;
      if (view === 'software' && (n === 'database-hit' || pn === 'database' || n === 'pms-hit' || pn === 'pms' || n === 'ml-hit')) hoveringClickable = true;
      if (view === 'admin' && (n === 'admin-hit' || pn === 'admin-screen')) hoveringClickable = true;
      if (view === 'adminscreen' && (n === 'admin-ip-hit' || n === 'admin-device-hit' || n === 'admin-lfns-hit')) hoveringClickable = true;
      if (view === 'database' && n === 'database-detail') hoveringClickable = true;
      if (view === 'pms' && n === 'pms-detail') hoveringClickable = true;
      if (view === 'ml' && n === 'ml-detail') hoveringClickable = true;
      if (view === 'patient' && (n === 'sensor-ecg' || n === 'sensor-spo2')) hoveringClickable = true;
    }
    canvas.style.cursor = hoveringClickable ? 'pointer' : (dragMode ? 'grab' : 'default');

    scene.traverse(function (o) {
      if (o.name === 'wifi' || o.name === 'wifi-sw' || o.name === 'wifi-admin' || o.name === 'wifi-admin-sw') {
        var targetScale = hoveringWifi ? 1.25 : 1.0;
        var s = o.scale.x + (targetScale - o.scale.x) * 0.1;
        o.scale.set(s, s, s);
      }
    });
  }

  function showInfo(d) {
    var panel = document.getElementById('cviz-info');
    if (!panel) return;
    panel.querySelector('h4').textContent = d.title;
    panel.querySelector('p').textContent  = d.desc;
    panel.classList.add('visible');
  }

  function hideInfo() {
    var panel = document.getElementById('cviz-info');
    if (panel) panel.classList.remove('visible');
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  RESIZE
  // ═══════════════════════════════════════════════════════════════════════════

  var sensorData = {
    ecg: {
      title: 'ECG Sensor (AD8232) \u2014 monitoring output',
      sub: 'Heart activity \u00B7 ADC1 on GPIO4 \u00B7 leads-off on GPIO5 / GPIO6',
      items: [
        'ECG waveform: 48 ADC samples per packet (12-bit, 0 to 4095) from GPIO4. The board samples at 250 Hz and keeps every 4th sample (62.5 Hz).',
        'Heart rate: BPM from the average of the last 4 R-R intervals.',
        'R-R interval: the time between two beats in ms.',
        'R-peak flag: set when the board finds a beat. Heart rate clears if no beat comes for 2.4 s.',
        'Leads-off status: LO+ (GPIO5) or LO- (GPIO6) is HIGH when an electrode is detached.',
        'Packet fields: ecg_sample_window, ecg_raw_adc, instant_bpm, ecg_rr_interval_ms, r_peak_detected, leads_off_detected.'
      ]
    },
    spo2: {
      title: 'SpO\u2082 Sensor (MAX30102) \u2014 monitoring output',
      sub: 'Oxygen and pulse \u00B7 I\u00B2C on GPIO8 / GPIO9 \u00B7 data-ready on GPIO10',
      items: [
        'SpO\u2082 percent: blood oxygen from the red and IR ratio, updated every second.',
        'Pulse rate: BPM from the IR pulse peaks, averaged over the last 4 beats.',
        'Perfusion index: pulse strength at the finger, in percent.',
        'IR raw value: 18-bit IR count. A finger is detected above 15,000.',
        'Finger and sensor status: finger_detected and max30102_online flags.',
        'Packet fields: spo2_percent, pulse_bpm, perfusion_index, ir_raw, finger_detected, max30102_online.'
      ]
    },
    esp32: {
      title: 'ESP32-S3 \u2014 data sent to the two dashboards',
      sub: 'Wi-Fi 802.11 b/g/n \u00B7 HTTP POST every 500 ms (2 Hz) \u00B7 admin gateway and doctor UI',
      items: [
        'Admin dashboard (gateway): receives every telemetry packet at POST /api/v1/telemetry/request on GATEWAY_ENDPOINT.',
        'Doctor dashboard: receives the same packet at POST /api/v1/telemetry/request. The ESP32 learns this address from doctor_endpoint in the gateway ACK and saves it in flash.',
        'Every packet: request_id, device_id, patient_id, timestamp_ms, task_type, t_device_ms and buffered_count.',
        'Measurements: ecg_raw_adc, ecg_rr_interval_ms, instant_bpm, r_peak_detected, leads_off_detected, max30102_online, finger_detected, ir_raw, pulse_bpm, spo2_percent, perfusion_index and ecg_sample_window (48 samples).',
        'Task type cycles every 500 ms while both sensors are active: ECG_ANALYSIS, PULSE_SPO2_PROCESS, VITALS_FUSION. QoS: 200 ms max delay, 32 to 64 MB memory, 30 to 60 compute units.',
        'Gateway ACK back to the ESP32: request_id, node, node_name, t_resp_ms, t_e2e_ms, nearest_ms, reduction_pct, rhythm, spo2_status and doctor_endpoint.',
        'If a link fails, packets wait in a 24-slot ring buffer (about 12 s) and are resent when the link returns.',
        'The admin dashboard sets the doctor IP and port. The gateway puts it in each ACK as doctor_endpoint; the ESP32 saves it as pms-link / doctor_ep.'
      ]
    },
    database: {
      title: 'Database \u2014 JSON storage details',
      sub: 'FrontEnd/my-app/data/pms.json \u00B7 written by the Next.js API \u00B7 read on every page load',
      items: [
        'One JSON file stores the whole doctor app: patients, devices, readings, alerts and clinical records.',
        'File location: FrontEnd/my-app/data/pms.json. The app reads it on start and writes it after each change.',
        'patients: patient_code, name, age, gender, phone, ward and bed. A new ESP32 patient code also creates a patient profile.',
        'devices: device_id, patient_code, firmware and last_seen. The Devices tab uses last_seen to show online or offline.',
        'readings: device_id, patient_code, recorded_at, instant_bpm, spo2_percent, pulse_bpm, ecg_sample_window (48 samples) and status flags.',
        'alerts: type, severity, message, created_at, acknowledged and the related reading. An unacknowledged alert blocks duplicates of the same type.',
        'records: patient_code, title, notes, author and created_at. Doctors add clinical notes from the patient view.',
        'The AI check reads static profile and clinical record fields from this file. It does not use live ECG or SpO\u2082 values.'
      ]
    },
    pms: {
      title: 'PMS (Patient Management System) \u2014 what it can do',
      sub: 'Next.js 15 clinician app \u00B7 localhost:3000 \u00B7 tabs: Patients, Monitoring, Alerts, Devices',
      items: [
        'Add patients: create a patient with patient_code, name, age, gender, ward and bed. A new ESP32 patient code also creates a profile on first contact.',
        'Edit patients: update profile details and risk notes from the Patients tab.',
        'Add clinical records: doctors add visit notes, diagnosis and history to a patient. Records are kept in pms.json.',
        'Register devices: add an ESP32-S3 board by device_id and assign it to a patient. The Devices tab lists each board and its last_seen time.',
        'Monitor results: the Monitoring tab shows one live card per ESP32 device with heart rate, SpO\u2082, pulse, leads status and online state, refreshed every 2 s.',
        'View device detail: a device page shows live vitals, an ECG waveform chart, reading history and clinical records.',
        'Handle alerts: rules create alerts for leads off, low signal quality, heart rate high / low, R-R long / short, arrhythmia, low SpO\u2082, low perfusion and finger not detected. New alerts play a sound and show a popup.',
        'Acknowledge alerts: doctors acknowledge alerts in the Alerts tab. One unacknowledged alert per type prevents duplicates.',
        'Run AI check: the AI card scores the patient profile and newest records with two unsupervised models; Flag in Alerts adds one ai_anomaly alert.',
        'Data link: every POST /api/v1/telemetry/request packet from the ESP32 is stored as a new reading and triggers the clinical rules.'
      ]
    },
    ml: {
      title: 'ML models \u2014 AI anomaly check details',
      sub: 'Isolation Forest (200 trees) + Dense Autoencoder (35 \u2192 24 \u2192 12 \u2192 24 \u2192 35) \u00B7 35 static fields',
      items: [
        'Purpose: give the doctor an early warning from stored patient data. It is a hint, not a diagnosis.',
        'Inputs: 35 static fields from the patient profile and newest clinical records, such as age, gender, history, triage vitals and lab values. Live ECG and SpO\u2082 are not inputs.',
        'Missing fields: filled with training medians before scoring.',
        'Isolation Forest: 200 random trees split random features. A point isolated in few splits gets a higher anomaly score.',
        'Dense Autoencoder: compresses the 35 values to 24, then 12, and rebuilds them back to 35. High rebuild error means unusual.',
        'Output: both models give a score for each patient snapshot. The AI card shows AI flagged, No flag or Limited data, with used fields and missing count.',
        'Alert: Flag in Alerts adds one ai_anomaly alert. Severity is medium; it is high when both models flag.',
        'Metrics on the KEMU test set (368 rows): AUC about 0.54 to 0.55; 19 of 368 rows flagged; at 0.286 recall precision is 0.000. Live vitals are not inputs yet.'
      ]
    }
  };

  Object.assign(sensorData, {
    adminIp: {
      title: 'Save & publish doctor IP \u2014 admin task details',
      sub: 'Doctor Frontend Link card \u00B7 Save & Push to ESP32 \u00B7 gateway builds doctor_endpoint \u00B7 ESP32 saves it in flash',
      items: [
        'The bio-medical engineer opens the admin dashboard (gateway_server.py, port 8080) and finds the Doctor Frontend Link card.',
        'The engineer types the doctor frontend IP (for example 192.168.1.50) and port (3000), then clicks Save & Push to ESP32.',
        'The admin page sends POST /api/v1/doctor-frontend to the gateway with enabled, host and port.',
        'The gateway builds http://<IP>:<PORT>/api/v1/telemetry/request and adds it as doctor_endpoint to every telemetry ACK.',
        'The ESP32 reads doctor_endpoint from each ACK and saves it in flash as pms-link / doctor_ep.',
        'The ESP32 then posts every packet to both the gateway and the doctor frontend. If one link fails, it buffers the packet and retries only that receiver.',
        'Disable makes doctor_endpoint empty, so the ESP32 posts to the gateway only. The last saved IP and port stay stored.',
        'The doctor frontend must run on port 3000 with POST /api/v1/telemetry/request, and the laptop firewall must allow it.'
      ]
    },
    adminDevice: {
      title: 'Monitor the device \u2014 admin task details',
      sub: 'Live ESP32-S3 stream on the admin dashboard \u00B7 2 Hz packets \u00B7 badge turns online',
      items: [
        'The ESP32-S3 sends a JSON telemetry packet every 500 ms (2 Hz) to POST /api/v1/telemetry/request on the gateway (http://<laptop-ip>:8080).',
        'The header badge starts as Waiting for ESP32-S3 and turns green when packets arrive.',
        'The Live Vitals card shows AD8232 ECG rate in BPM and R-R interval, MAX30102 SpO2 %, pulse BPM and perfusion index.',
        'Sensor Contact shows leads-off and finger-detected flags. The ESP32 buffer count shows packets held for retry.',
        'The ECG chart draws the last 48-sample window on a rolling waveform.',
        'The dashboard counts requests processed and failed/held, and keeps the latest dispatch trace: task, fog node, T_dev, T_net, T_queue, T_proc, LFNS time, nearest time and reduction.',
        'The gateway can run with --simulate-esp32 to send synthetic packets for testing before the board is connected.'
      ]
    },
    adminLfns: {
      title: 'LFNS system \u2014 admin task details',
      sub: 'Latency-Aware Fog Node Selection \u00B7 runs in the gateway on every packet \u00B7 fog nodes F1 to F4',
      items: [
        'LFNS means Latency-Aware Fog Node Selection. The local gateway runs it for every telemetry packet before it sends the task.',
        'Four fog nodes exist: F1 Ward Gateway (10 ms base RTT), F2 Caregiver Tablet (20 ms), F3 Clinic Server (30 ms) and F4 Hospital Server (50 ms).',
        'Step 1, filter: a node must be connected, authorized, support the task type (ECG analysis, pulse/SpO2 process or vitals fusion) and have enough free RAM.',
        'Step 2, estimate: Estimate = T_network (RTT average) + T_queue (waiting jobs) + T_processing (compute units / node capacity).',
        'Step 3, select: LFNS picks the node with the lowest estimate. A tie goes to the node with the lower communication cost.',
        'Step 4, feedback: queue time goes up when a task is assigned. Real elapsed times then update the node averages (EMA).',
        'The dashboard compares LFNS with Nearest-Node and Round-Robin, and shows mean response, reduction and cloud sync count.',
        'Worked example: Nearest-Node picks F1 at 145 ms; LFNS picks F3 at 55 ms. That is a 62.07 % latency reduction.',
        'Test scenarios include normal LAN, heavy load, one busy node, slower network and node disconnected.'
      ]
    }
  });

  function showSensorPanel(key) {
    var d = sensorData[key];
    var panel = document.getElementById('cviz-sensor-panel');
    if (!d || !panel) return;
    var title = document.getElementById('cviz-sensor-title');
    var sub = document.getElementById('cviz-sensor-sub');
    var list = document.getElementById('cviz-sensor-list');
    if (!title || !sub || !list) return;
    title.textContent = d.title;
    sub.textContent = d.sub;
    while (list.firstChild) list.removeChild(list.firstChild);
    for (var i = 0; i < d.items.length; i++) {
      var li = document.createElement('li');
      li.textContent = d.items[i];
      list.appendChild(li);
    }
    panel.classList.add('visible');
  }

  function hideSensorPanel() {
    var panel = document.getElementById('cviz-sensor-panel');
    if (panel) panel.classList.remove('visible');
  }

  function onResize() {
    var c = document.getElementById('cviz-container');
    if (!c) return;
    var w = c.clientWidth, h = c.clientHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  BOOT
  // ═══════════════════════════════════════════════════════════════════════════

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
