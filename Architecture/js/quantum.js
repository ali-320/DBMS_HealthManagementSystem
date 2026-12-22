/**
 * Quantum Neural Network — Layered 3D Architecture Explorer
 *
 * 3 layers, each with stages:
 *   Layer 1 (Overview):    Stage 1 Training | Stage 2 Screening/Inference
 *   Layer 2 (Classical):   Stage 1 Featurization | Stage 2 Feature Selection | Stage 3 Qubit Encoding
 *   Layer 3 (Dual Analysis): Stage 1 Classical | Stage 2 Quantum | Stage 3 Final Result
 *
 * Navigation:
 *   - "Go Deeper" (right) descends a layer, "Go Up" (left) ascends
 *   - Stage arrows (bottom bar) move between stages within a layer
 *   - Continuous 360° auto-rotate; drag mode for orbit + focal zoom
 *   - Click components for info panels
 */

(function () {
  'use strict';

  // ─── Layer / Stage state ──────────────────────────────────────────────────
  var LAYERS = [
    {
      name: 'Overview',
      stages: [
        {
          title: 'Training',
          desc: 'The Hybrid QNN classifier is trained on known drug properties (e.g. cancer drugs from ChEMBL with pIC50 labels) so it learns what an active molecule looks like.'
        },
        {
          title: 'Screening',
          desc: 'The trained classifier is given a list of new candidate molecules. It analyses each one and outputs a ranked list of compounds predicted to work as a cancer drug.'
        }
      ]
    },
    {
      name: 'Classical Layer',
      stages: [
        {
          title: 'Featurization',
          desc: 'Raw SMILES strings converted to numerical formats via RDKit featurization.'
        },
        {
          title: 'Feature Selection',
          desc: 'A classical model filters the features relevant to the drug class being classified. The remaining features are then split into classical features (stay local) and quantum features (sent to the quantum computer).'
        },
        {
          title: 'Qubit Encoding',
          desc: 'The quantum features are encoded onto qubits using angle, amplitude, or IQP encoding — mapping up to 30 dimensions onto ~30 qubits — then transmitted to the IBM quantum computer.'
        }
      ]
    },
    {
      name: 'Dual Analysis',
      stages: [
        {
          title: 'Classical Analysis',
          desc: 'Classical features are processed by the classical model running on our system. It analyses the molecular descriptors and produces a drug-likeness score for each compound.'
        },
        {
          title: 'Quantum Analysis',
          desc: 'Quantum features run through the variational quantum circuit on the IBM quantum computer. Superposition explores vast molecular spaces and entanglement captures bond dependencies, producing a quantum score per compound.'
        },
        {
          title: 'Final Result',
          desc: 'Scores from the classical and quantum models are combined into a single confidence value per molecule, producing the final ranked list of drug candidates in the trained category.'
        }
      ]
    }
  ];

  var layer = 0;
  var stage = 0;

  // ─── State ────────────────────────────────────────────────────────────────
  var dragMode = false;
  var transitioning = false;
  var autoRotateAngle = 0;
  var clickStart = { x: 0, y: 0 };
  var zoomTarget = null;

  // ─── Three.js essentials ───────────────────────────────────────────────────
  var scene, camera, renderer, controls, raycaster, mouse;
  var currentSceneGroup = null;

  // ─── Colours ───────────────────────────────────────────────────────────────
  var C = {
    blue:       0x1d8cf8,
    brightBlue: 0x3ea6ff,
    cyan:       0x00F0FF,
    purple:     0x8A2BE2,
    brightPurple: 0xB388FF,
    red:        0xEF4444,
    green:      0x22C55E,
    amber:      0xF59E0B,
    darkGrid:   0x0a1628,
    gridLine:   0x142840,
  };

  // ─── Materials ─────────────────────────────────────────────────────────────
  var M = {
    blueWire:     new THREE.LineBasicMaterial({ color: C.blue,         transparent: true, opacity: 0.95 }),
    brightWire:   new THREE.LineBasicMaterial({ color: C.brightBlue,   transparent: true, opacity: 0.85 }),
    cyanWire:     new THREE.LineBasicMaterial({ color: C.cyan,         transparent: true, opacity: 0.75 }),
    purpleWire:   new THREE.LineBasicMaterial({ color: C.purple,       transparent: true, opacity: 0.9 }),
    brightPurple: new THREE.LineBasicMaterial({ color: C.brightPurple, transparent: true, opacity: 0.95 }),
    greenWire:    new THREE.LineBasicMaterial({ color: C.green,        transparent: true, opacity: 0.95 }),
    redWire:      new THREE.LineBasicMaterial({ color: C.red,          transparent: true, opacity: 0.85 }),
    amberWire:    new THREE.LineBasicMaterial({ color: C.amber,        transparent: true, opacity: 0.9 }),
    hit:          new THREE.MeshBasicMaterial({ visible: false }),
    blueFill:     new THREE.MeshBasicMaterial({ color: C.blue,   transparent: true, opacity: 0.12 }),
    purpleFill:   new THREE.MeshBasicMaterial({ color: C.purple, transparent: true, opacity: 0.10 }),
    cyanFill:     new THREE.MeshBasicMaterial({ color: C.cyan,   transparent: true, opacity: 0.08 }),
    greenFill:    new THREE.MeshBasicMaterial({ color: C.green,  transparent: true, opacity: 0.10 }),
    amberFill:    new THREE.MeshBasicMaterial({ color: C.amber,  transparent: true, opacity: 0.10 }),
  };

  // ═══════════════════════════════════════════════════════════════════════════
  //  HELPERS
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
    var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false }));
    sp.scale.set(3.2, 0.8, 1);
    sp.renderOrder = 999;
    return sp;
  }

  function labelSmall(text, color, fontSize) {
    fontSize = fontSize || 28;
    var sp = labelSprite(text, color, fontSize);
    sp.scale.set(3, 0.8, 1);
    return sp;
  }

  function wireBox(w, h, d, mat) {
    var g = new THREE.Group();
    var b = new THREE.BoxGeometry(w, h, d);
    g.add(new THREE.LineSegments(new THREE.EdgesGeometry(b), mat || M.blueWire));
    g.add(new THREE.Mesh(b, M.hit));
    return g;
  }

  function wireCyl(rt, rb, ht, seg, mat) {
    var g = new THREE.Group();
    var c = new THREE.CylinderGeometry(rt, rb, ht, seg);
    g.add(new THREE.LineSegments(new THREE.EdgesGeometry(c), mat || M.blueWire));
    g.add(new THREE.Mesh(c, M.hit));
    return g;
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

  function arrowBetween(x1, y1, x2, y2, mat, headSize) {
    headSize = headSize || 0.16;
    var dx = x2 - x1, dy = y2 - y1;
    var len = Math.sqrt(dx * dx + dy * dy);
    if (len < 0.01) return new THREE.Group();
    var angle = Math.atan2(dy, dx);
    var g = new THREE.Group();
    var shaft = new THREE.CylinderGeometry(0.025, 0.025, len, 6);
    var shaftMesh = new THREE.LineSegments(new THREE.EdgesGeometry(shaft), mat || M.greenWire);
    shaftMesh.rotation.z = Math.PI / 2;
    g.add(shaftMesh);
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

  function gridFloor(y) {
    var g = new THREE.Group();
    var grid = new THREE.GridHelper(50, 50, C.gridLine, C.darkGrid);
    grid.position.y = y || -3;
    g.add(grid);
    var plane = new THREE.Mesh(
      new THREE.PlaneGeometry(50, 50),
      new THREE.MeshBasicMaterial({ color: C.blue, transparent: true, opacity: 0.03, side: THREE.DoubleSide })
    );
    plane.rotation.x = -Math.PI / 2;
    plane.position.y = y || -3;
    g.add(plane);
    return g;
  }

  function createWiFiGroup(name) {
    var wifiGroup = new THREE.Group();
    wifiGroup.name = name || 'wifi';
    var arc1 = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.TorusGeometry(0.55, 0.025, 4, 16, Math.PI * 1.1)), M.cyanWire);
    arc1.userData.pulse = true; arc1.userData.idx = 0;
    wifiGroup.add(arc1);
    var arc2 = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.TorusGeometry(0.38, 0.025, 4, 16, Math.PI * 1.1)), M.cyanWire);
    arc2.userData.pulse = true; arc2.userData.idx = 1;
    wifiGroup.add(arc2);
    wifiGroup.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.SphereGeometry(0.08, 6, 4)), M.cyanWire));
    var wfHit = new THREE.Mesh(new THREE.SphereGeometry(1.2, 8, 6), M.hit);
    wfHit.name = name || 'wifi';
    wifiGroup.add(wfHit);
    return wifiGroup;
  }

  function createDatabase(label, x, y, mat) {
    var db = new THREE.Group();
    db.position.set(x, y || 0.5, 0);
    var body = wireCyl(1.0, 1.0, 2.2, 16, mat || M.brightWire);
    db.add(body);
    for (var i = 0; i < 3; i++) {
      var ring = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.TorusGeometry(1.0, 0.02, 4, 20)), M.cyanWire);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = -0.65 + i * 0.65;
      db.add(ring);
    }
    if (label) {
      var lbl = labelSmall(label, '#EF4444', 60);
      lbl.position.set(x, (y || 0.5) + 2.6, 0);
      db.userData.label = lbl;
    }
    return db;
  }

  /**
   * Dyson-sphere style visualisation — outer geodesic cage + inner sphere +
   * orbital rings. Gently pulses between 0.78 and 1.0 scale (never exceeds
   * the original box dimensions) to suggest data transformation.
   * Sized to match a 4.6 × 3.0 × 1.4 process box (radius ≈ 1.5).
   */
  function dysonSphere() {
    var g = new THREE.Group();
    var matOuter = new THREE.LineBasicMaterial({ color: C.cyan, transparent: true, opacity: 0.9 });
    var matInner = new THREE.LineBasicMaterial({ color: C.brightBlue, transparent: true, opacity: 0.55 });
    var matRing  = new THREE.LineBasicMaterial({ color: C.brightPurple, transparent: true, opacity: 0.65 });

    var R = 1.5;

    // outer geodesic cage (dyson shell)
    var outer = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(R, 1)), matOuter);
    g.add(outer);

    // inner core sphere
    var inner = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(R * 0.55, 0)), matInner);
    g.add(inner);

    // three orbital rings at different tilts
    for (var i = 0; i < 3; i++) {
      var ring = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.TorusGeometry(R * 1.02, 0.02, 4, 48)), matRing
      );
      ring.rotation.x = (i / 3) * Math.PI;
      ring.rotation.y = (i / 3) * Math.PI * 0.7;
      ring.userData.dysonSpin = i;
      g.add(ring);
    }

    // hit target for clicks
    var hit = new THREE.Mesh(new THREE.SphereGeometry(R, 8, 6), M.hit);
    g.add(hit);

    g.userData.dysonPulse = true;
    g.userData.dysonBase = 0.78; // start small (box-like collapsed state)
    g.userData.dysonMax = 1.0;   // never grow beyond original box size
    return g;
  }

  /**
   * 3D atomic model — nucleus + electron orbital clouds, sized to match a
   * 4.4 × 2.0 box (width ≈ 4.4, so overall radius ≈ 2.0).
   */
  function atomModel() {
    var g = new THREE.Group();

    // nucleus: cluster of small spheres
    var nMat = new THREE.LineBasicMaterial({ color: C.amber, transparent: true, opacity: 0.95 });
    var offsets = [[0,0,0],[0.22,0.12,0.1],[-0.18,0.16,-0.08],[0.1,-0.2,0.14],[-0.12,-0.14,-0.12]];
    for (var i = 0; i < offsets.length; i++) {
      var n = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.SphereGeometry(0.17, 8, 6)), nMat);
      n.position.set(offsets[i][0], offsets[i][1], offsets[i][2]);
      n.userData.neuronPulse = true;
      n.userData.neuronIdx = i;
      g.add(n);
    }

    // orbital holder — all clouds spin together
    var orbitals = new THREE.Group();
    orbitals.userData.atomSpin = true;
    function cloud(rx, ry, rz, color) {
      var geo = new THREE.SphereGeometry(1, 18, 14);
      var mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        color: color, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false
      }));
      mesh.scale.set(rx, ry, rz);
      orbitals.add(mesh);
      var wire = new THREE.LineSegments(new THREE.EdgesGeometry(geo),
        new THREE.LineBasicMaterial({ color: color, transparent: true, opacity: 0.35 }));
      wire.scale.set(rx, ry, rz);
      orbitals.add(wire);
      return mesh;
    }

    // s-orbital shell (round) + two p-orbital lobes at tilts
    cloud(2.0, 2.0, 2.0, C.cyan);
    var p1 = cloud(2.0, 0.7, 0.7, C.brightBlue);
    p1.rotation.z = Math.PI / 4;
    orbitals.children[orbitals.children.length - 1].rotation.z = Math.PI / 4;
    var p2 = cloud(0.7, 2.0, 0.7, C.brightPurple);
    p2.rotation.x = Math.PI / 5;
    orbitals.children[orbitals.children.length - 1].rotation.x = Math.PI / 5;
    g.add(orbitals);

    // electrons: tiny spheres with faint orbit rings
    for (var e = 0; e < 3; e++) {
      var ringPts = [];
      for (var k = 0; k <= 48; k++) {
        var a = (k / 48) * Math.PI * 2;
        ringPts.push(new THREE.Vector3(Math.cos(a) * 2.1, 0, Math.sin(a) * 2.1));
      }
      var ring = new THREE.Line(new THREE.BufferGeometry().setFromPoints(ringPts),
        new THREE.LineBasicMaterial({ color: C.cyan, transparent: true, opacity: 0.2 }));
      ring.rotation.x = (e / 3) * Math.PI;
      ring.rotation.z = (e / 3) * Math.PI * 0.6;
      g.add(ring);

      var el = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.SphereGeometry(0.1, 6, 4)),
        new THREE.LineBasicMaterial({ color: C.cyan, transparent: true, opacity: 0.95 })
      );
      el.userData.electron = true;
      el.userData.eIdx = e;
      g.add(el);
    }

    // invisible hit sphere for clicks
    g.add(new THREE.Mesh(new THREE.SphereGeometry(2.1, 8, 6), M.hit));
    return g;
  }

  /** Wireframe molecular structure: one benzene ring bonded to O and N. */
  function moleculeStructure() {
    var g = new THREE.Group();
    var matRing = new THREE.LineBasicMaterial({ color: C.brightBlue, transparent: true, opacity: 0.95 });
    var matBond = new THREE.LineBasicMaterial({ color: C.cyan, transparent: true, opacity: 0.85 });

    // benzene hexagon
    var r = 1.4;
    var pts = [];
    for (var i = 0; i <= 6; i++) {
      var a = (i / 6) * Math.PI * 2 - Math.PI / 2;
      pts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0));
    }
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), matRing));

    // inner double-bond hint
    var pts2 = [];
    for (var j = 0; j <= 6; j++) {
      var a2 = (j / 6) * Math.PI * 2 - Math.PI / 2;
      pts2.push(new THREE.Vector3(Math.cos(a2) * r * 0.65, Math.sin(a2) * r * 0.65, 0));
    }
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts2),
      new THREE.LineBasicMaterial({ color: C.brightBlue, transparent: true, opacity: 0.4 })));

    function atom(x, y, radius) {
      var s = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.SphereGeometry(radius, 8, 6)),
        new THREE.LineBasicMaterial({ color: C.cyan, transparent: true, opacity: 0.95 }));
      s.position.set(x, y, 0);
      s.userData.neuronPulse = true;
      s.userData.neuronIdx = Math.random() * 6;
      g.add(s);
      return s;
    }

    function bond(x1, y1, x2, y2) {
      var geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(x1, y1, 0), new THREE.Vector3(x2, y2, 0)
      ]);
      g.add(new THREE.Line(geo, matBond));
    }

    // bond to Oxygen (upper right)
    var oxX = r + 1.1, oxY = 0.7;
    bond(r * Math.cos(-Math.PI / 6), r * Math.sin(-Math.PI / 6), oxX, oxY);
    var oAtom = atom(oxX, oxY, 0.3);
    var oLbl = labelSmall('O', '#00F0FF', 60);
    oLbl.position.set(oxX, oxY, 0.4);
    oLbl.scale.set(1.0, 0.5, 1);
    g.add(oLbl);

    // bond to Nitrogen (lower right)
    var nxX = r + 1.1, nxY = -0.7;
    bond(r * Math.cos(Math.PI / 6), r * Math.sin(Math.PI / 6), nxX, nxY);
    var nAtom = atom(nxX, nxY, 0.3);
    var nLbl = labelSmall('N', '#00F0FF', 60);
    nLbl.position.set(nxX, nxY, 0.4);
    nLbl.scale.set(1.0, 0.5, 1);
    g.add(nLbl);

    return g;
  }

  /** Columns of interconnected neuron spheres — used inside model blocks. */
  function addNeurons(group, w, h, cols, rows) {
    cols = cols || 3;
    rows = rows || 4;
    var matN = new THREE.LineBasicMaterial({ color: C.cyan, transparent: true, opacity: 0.8 });
    var matL = new THREE.LineBasicMaterial({ color: C.cyan, transparent: true, opacity: 0.25 });
    var positions = [];
    var idx = 0;
    for (var c = 0; c < cols; c++) {
      positions[c] = [];
      var cx = -w / 2 + (w / (cols + 1)) * (c + 1);
      for (var r = 0; r < rows; r++) {
        var cy = -h / 2 + (h / (rows + 1)) * (r + 1);
        var node = new THREE.LineSegments(
          new THREE.EdgesGeometry(new THREE.SphereGeometry(0.09, 6, 4)), matN
        );
        node.position.set(cx, cy, 0.72);
        node.userData.neuronPulse = true;
        node.userData.neuronIdx = idx++;
        group.add(node);
        positions[c].push(new THREE.Vector3(cx, cy, 0.72));
      }
    }
    // connect adjacent columns
    for (var c2 = 0; c2 < cols - 1; c2++) {
      for (var r1 = 0; r1 < rows; r1++) {
        for (var r2 = 0; r2 < rows; r2++) {
          if (Math.abs(r1 - r2) > 1) continue; // limit connections for clarity
          var geo = new THREE.BufferGeometry().setFromPoints([
            positions[c2][r1], positions[c2 + 1][r2]
          ]);
          group.add(new THREE.Line(geo, matL));
        }
      }
    }
  }

  /** Simple wireframe box with a title — used as a "process block". */
  function processBlock(w, h, title, color, mat, withNeurons) {
    var g = wireBox(w, h, 1.4, mat || M.brightWire);
    var lbl = labelSmall(title, color || '#EF4444', 55);
    lbl.position.y = h / 2 + 0.7;
    lbl.userData.isStatic = true;
    g.add(lbl);
    if (withNeurons) addNeurons(g, w, h, 3, 4);
    g.userData.isStatic = true;
    return g;
  }

  /** Rank list visual: descending bars. */
  function rankList(x, y) {
    var g = new THREE.Group();
    g.position.set(x, y, 0);
    var heights = [2.4, 1.9, 1.5, 1.1, 0.7];
    var colors = [M.greenWire, M.greenWire, M.cyanWire, M.cyanWire, M.amberWire];
    for (var i = 0; i < heights.length; i++) {
      var bar = wireBox(0.55, heights[i], 0.55, colors[i]);
      bar.position.set((i - 2) * 0.85, heights[i] / 2 - 1.5, 0);
      g.add(bar);
    }
    return g;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  SCENE BUILDERS — one per layer/stage
  // ═══════════════════════════════════════════════════════════════════════════

  // ---- Layer 1, Stage 1 : Training ------------------------------------------
  function buildL1S1() {
    var sc = new THREE.Group();
    sc.add(gridFloor(-3));

    // ChEMBL dataset
    var db = createDatabase('ChEMBL DATASET', -10, 0.5);
    db.name = 'chembl';
    // orbiting molecule dots around the dataset
    for (var mi = 0; mi < 6; mi++) {
      var mol = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.SphereGeometry(0.1, 6, 4)),
        M.brightWire
      );
      mol.userData.orbitMol = true;
      mol.userData.molIdx = mi;
      mol.userData.molCenter = { x: -10, y: 0.5 };
      db.add(mol);
    }
    sc.add(db);
    sc.add(db.userData.label);
    sc.add(labelSmall('known drugs + pIC50 labels', '#3ea6ff', 38).translateX(-10).translateY(-2.0).scale.set(3.4, 0.7, 1));

    // arrow
    var a1 = arrow(3.0, M.greenWire, 0.24); a1.position.set(-6.2, 0.5, 0); sc.add(a1);

    // QNN classifier block
    var qnn = processBlock(4.2, 3.0, 'HYBRID QNN CLASSIFIER', '#B388FF', null, true);
    qnn.position.set(0, 0.5, 0);
    qnn.name = 'qnn';
    sc.add(qnn);
    sc.add(labelSmall('feature map + variational ansatz', '#3ea6ff', 36).translateX(0).translateY(-2.3).scale.set(3.6, 0.7, 1));

    // arrow out
    var a2 = arrow(3.0, M.greenWire, 0.24); a2.position.set(4.8, 0.5, 0); sc.add(a2);

    // Trained model badge
    var badge = processBlock(3.6, 2.2, 'TRAINED MODEL', '#22C55E', M.greenWire, true);
    badge.position.set(10, 0.5, 0);
    badge.name = 'trained';
    sc.add(badge);
    sc.add(labelSmall("'what a cancer drug looks like'", '#22C55E', 36).translateX(10).translateY(-1.6).scale.set(3.8, 0.7, 1));

    return sc;
  }

  // ---- Layer 1, Stage 2 : Screening / Inference ------------------------------
  function buildL1S2() {
    var sc = new THREE.Group();
    sc.add(gridFloor(-3));

    // input: ChEMBL dataset with orbiting molecules
    var db = createDatabase('New Molecules', -11, 0.8);
    for (var mi = 0; mi < 6; mi++) {
      var mol = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.SphereGeometry(0.1, 6, 4)),
        M.brightWire
      );
      mol.userData.orbitMol = true;
      mol.userData.molIdx = mi;
      db.add(mol);
    }
    db.name = 'input';
    sc.add(db);
    sc.add(db.userData.label);
    sc.add(labelSmall('unseen molecules to screen', '#3ea6ff', 36).translateX(-11).translateY(-1.5).scale.set(3.4, 0.7, 1));

    var a1 = arrow(3.0, M.greenWire, 0.24); a1.position.set(-7.2, 0.8, 0); sc.add(a1);

    // frozen trained QNN
    var qnn = processBlock(4.4, 3.2, 'TRAINED Hybrid-QNN', '#B388FF', null, true);
    qnn.position.set(-1.5, 0.8, 0);
    qnn.name = 'qnn';
    sc.add(qnn);
    sc.add(labelSmall('scores each molecule', '#3ea6ff', 36).translateX(-1.5).translateY(-1.7).scale.set(3.0, 0.7, 1));

    var a2 = arrow(3.2, M.greenWire, 0.24); a2.position.set(3.0, 0.8, 0); sc.add(a2);

    // ranked output
    var rl = rankList(9.5, 0.4);
    sc.add(rl);
    sc.add(labelSmall('RANKED ACTIVES', '#22C55E', 60).translateX(9.5).translateY(2.4));
    sc.add(labelSmall('predicted cancer-drug candidates', '#22C55E', 36).translateX(9.5).translateY(-2.4).scale.set(3.8, 0.7, 1));

    return sc;
  }

  /**
   * Feature table — canvas-textured plane (5.6 × 3.5) with columns of
   * numerical features and rows of molecules M1–M4.
   */
  function featureTable() {
    var g = new THREE.Group();
    var c = document.createElement('canvas');
    c.width = 1024; c.height = 640;
    var ctx = c.getContext('2d');

    // panel background
    ctx.fillStyle = 'rgba(5,8,16,0.95)';
    ctx.strokeStyle = '#1d8cf8';
    ctx.lineWidth = 4;
    roundRect(ctx, 4, 4, 1016, 632, 14);
    ctx.fill(); ctx.stroke();

    var headers = [
      { t: 'Molecule',  u: '' },
      { t: 'Act. Energy', u: '(kJ/mol)' },
      { t: 'Mol. Weight', u: '(g/mol)' },
      { t: 'LogP',      u: '' }
    ];
    var rows = [
      ['M1', '47.3', '318.4', '3.82'],
      ['M2', '52.1', '286.3', '2.94'],
      ['M3', '44.6', '354.5', '4.21'],
      ['M4', '58.7', '302.4', '3.17']
    ];

    var L = 24, R = 1000, T = 24, B = 616;
    var bounds = [24, 224, 524, 824, 1000]; // column boundaries
    var centers = [124, 374, 674, 912];
    var rowH = (B - 124) / 4;

    // header background
    ctx.fillStyle = 'rgba(0,240,255,0.10)';
    ctx.fillRect(L, T, R - L, 100);

    // header text
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#00F0FF';
    for (var h = 0; h < headers.length; h++) {
      ctx.font = 'bold 40px monospace';
      ctx.fillText(headers[h].t, centers[h], 60);
      if (headers[h].u) {
        ctx.font = '26px monospace';
        ctx.fillStyle = 'rgba(0,240,255,0.7)';
        ctx.fillText(headers[h].u, centers[h], 97);
        ctx.fillStyle = '#00F0FF';
      }
    }

    // grid lines
    ctx.strokeStyle = 'rgba(29,140,248,0.7)';
    ctx.lineWidth = 1.5;
    for (var b = 0; b < bounds.length; b++) {
      ctx.beginPath(); ctx.moveTo(bounds[b], T); ctx.lineTo(bounds[b], B); ctx.stroke();
    }
    var ys = [124, 124 + rowH, 124 + rowH * 2, 124 + rowH * 3, B];
    for (var y = 0; y < ys.length; y++) {
      ctx.beginPath(); ctx.moveTo(L, ys[y]); ctx.lineTo(R, ys[y]); ctx.stroke();
    }

    // data rows
    ctx.font = '42px monospace';
    for (var r = 0; r < rows.length; r++) {
      var cy = 124 + rowH * r + rowH / 2;
      for (var col = 0; col < 4; col++) {
        ctx.fillStyle = col === 0 ? '#22C55E' : '#E5E7EB';
        ctx.fillText(rows[r][col], centers[col], cy);
      }
    }

    var tex = new THREE.CanvasTexture(c);
    var W = 5.6, H = 3.5;
    var plane = new THREE.Mesh(
      new THREE.PlaneGeometry(W, H),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
    );
    g.add(plane);
    // invisible hit target for clicks
    g.add(new THREE.Mesh(new THREE.PlaneGeometry(W, H), M.hit));
    return g;
  }

  // ---- Layer 2, Stage 1 : Featurization -------------------------------------
  function buildL2S1() {
    var sc = new THREE.Group();
    sc.add(gridFloor(-3));

    // SMILES input — molecular structure diagram
    var smiles = moleculeStructure();
    smiles.position.set(-11, 2.0, 0);
    smiles.name = 'smiles';
    sc.add(smiles);
    sc.add(labelSmall('SMILES DATASET', '#EF4444', 55).translateX(-11).translateY(4.4));
    sc.add(labelSmall('benzene ring + functional groups', '#3ea6ff', 36).translateX(-11).translateY(-1.0).scale.set(3.6, 0.7, 1));

    var a1 = arrow(3.0, M.greenWire, 0.24); a1.position.set(-5.5, 2.0, 0); sc.add(a1);

    // RDKit featurization — Dyson sphere (data transformation)
    var rdkit = dysonSphere();
    rdkit.position.set(-1.5, 2.0, 0);
    rdkit.name = 'rdkit';
    sc.add(rdkit);
    sc.add(labelSmall('RDKIT FEATURIZATION', '#00F0FF', 55).translateX(-1.5).translateY(3.7));
    sc.add(labelSmall('Morgan / ECFP fingerprints', '#3ea6ff', 36).translateX(-1.5).translateY(-0.6).scale.set(3.4, 0.7, 1));

    // split arrows
    var a2 = arrow(3.0, M.greenWire, 0.24); a2.position.set(3.0, 3.0, 0); sc.add(a2);
    var a3 = arrow(3.0, M.greenWire, 0.24); a3.position.set(3.0, 0.4, 0); sc.add(a3);

    // classical features — data table with example values
    var table = featureTable();
    table.position.set(8.5, 3.8, 0);
    table.name = 'numerical';
    sc.add(table);
    sc.add(labelSmall('CLASSICAL FEATURES', '#00F0FF', 55).translateX(8.5).translateY(6.25));

    // 3D data — atomic model with orbital clouds (below the table, above floor)
    var coord = atomModel();
    coord.position.set(8.5, -0.6, 0);
    coord.name = 'coords';
    sc.add(coord);
    sc.add(labelSmall('3D DATA', '#22C55E', 55).translateX(8.5).translateY(1.8));
    sc.add(labelSmall('electronic structure preserved → quantum', '#22C55E', 34).translateX(8.5).translateY(-3.15).scale.set(4.0, 0.65, 1));

    return sc;
  }

  /** Word-wrap a header to fit a column width (approx char width 18px @ 30px font). */
  function wrapText(text, maxChars) {
    var words = text.split(' ');
    var lines = [], cur = '';
    for (var i = 0; i < words.length; i++) {
      var test = cur ? cur + ' ' + words[i] : words[i];
      if (test.length > maxChars && cur) { lines.push(cur); cur = words[i]; }
      else cur = test;
    }
    if (cur) lines.push(cur);
    return lines;
  }

  /**
   * Generic titled data table — canvas panel with a title banner, header row
   * (auto-wrapped, with units) and data rows. Plane is 4.9 wide.
   * o = { title, color, headBg, headers: [[text, unit], ...], rows, widths }
   */
  function dataTable(o) {
    var g = new THREE.Group();
    var c = document.createElement('canvas');
    c.width = 1024; c.height = 720;
    var ctx = c.getContext('2d');

    // panel background + accent border
    ctx.fillStyle = 'rgba(5,8,16,0.95)';
    ctx.strokeStyle = o.color;
    ctx.lineWidth = 4;
    roundRect(ctx, 4, 4, 1016, 712, 14);
    ctx.fill(); ctx.stroke();

    var L = 24, R = 1000, T = 24;
    var TITLE_H = 70, HEAD_H = 110;
    var headTop = T + TITLE_H;       // 94
    var rowsTop = headTop + HEAD_H;  // 204
    var B = 696;
    var rowH = (B - rowsTop) / o.rows.length;

    // title banner
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 44px monospace';
    ctx.fillStyle = o.color;
    ctx.fillText(o.title, 512, T + TITLE_H / 2);

    // header background
    ctx.fillStyle = o.headBg;
    ctx.fillRect(L, headTop, R - L, HEAD_H);

    // column boundaries
    var bounds = [L];
    for (var w = 0; w < o.widths.length; w++) bounds.push(bounds[w] + o.widths[w]);
    bounds[bounds.length - 1] = R;
    var centers = [];
    for (var b2 = 0; b2 < o.widths.length; b2++) centers.push(bounds[b2] + o.widths[b2] / 2);

    // header text (auto-wrapped + unit line)
    var lineH = 30;
    for (var h = 0; h < o.headers.length; h++) {
      var maxChars = Math.floor((o.widths[h] - 16) / 18);
      var lines = wrapText(o.headers[h][0], maxChars);
      var unit = o.headers[h][1];
      var total = lines.length + (unit ? 1 : 0);
      var startY = headTop + (HEAD_H - total * lineH) / 2 + lineH / 2;
      ctx.font = 'bold 30px monospace';
      ctx.fillStyle = o.color;
      for (var li = 0; li < lines.length; li++) {
        ctx.fillText(lines[li], centers[h], startY + li * lineH);
      }
      if (unit) {
        ctx.font = '22px monospace';
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.fillText(unit, centers[h], startY + lines.length * lineH);
      }
    }

    // grid lines
    ctx.strokeStyle = 'rgba(29,140,248,0.7)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(L, headTop); ctx.lineTo(R, headTop); ctx.stroke();
    for (var vb = 0; vb < bounds.length; vb++) {
      ctx.beginPath(); ctx.moveTo(bounds[vb], headTop); ctx.lineTo(bounds[vb], B); ctx.stroke();
    }
    for (var ri = 0; ri <= o.rows.length; ri++) {
      var ly = rowsTop + ri * rowH;
      ctx.beginPath(); ctx.moveTo(L, ly); ctx.lineTo(R, ly); ctx.stroke();
    }

    // data rows
    ctx.font = '40px monospace';
    for (var r = 0; r < o.rows.length; r++) {
      var cy = rowsTop + rowH * r + rowH / 2;
      for (var col = 0; col < o.rows[r].length; col++) {
        ctx.fillStyle = col === 0 ? '#22C55E' : '#E5E7EB';
        ctx.fillText(o.rows[r][col], centers[col], cy);
      }
    }

    var tex = new THREE.CanvasTexture(c);
    var W = 4.9, H = W * 720 / 1024;
    var plane = new THREE.Mesh(
      new THREE.PlaneGeometry(W, H),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
    );
    g.add(plane);
    g.add(new THREE.Mesh(new THREE.PlaneGeometry(W, H), M.hit));
    return g;
  }

  // ---- Layer 2, Stage 2 : Feature Selection ---------------------------------
  function buildL2S2() {
    var sc = new THREE.Group();
    sc.add(gridFloor(-3));

    // feature matrix input — ChEMBL dataset with orbiting molecules
    var db = createDatabase('FEATURE MATRIX', -10, 0.8);
    for (var mi = 0; mi < 6; mi++) {
      var mol = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.SphereGeometry(0.1, 6, 4)),
        M.brightWire
      );
      mol.userData.orbitMol = true;
      mol.userData.molIdx = mi;
      db.add(mol);
    }
    db.name = 'fmatrix';
    sc.add(db);
    sc.add(db.userData.label);
    sc.add(labelSmall('molecular dataset (M1–M4)', '#3ea6ff', 36).translateX(-10).translateY(-1.7).scale.set(3.2, 0.7, 1));

    var a1 = arrow(3.0, M.greenWire, 0.24); a1.position.set(-6.2, 0.8, 0); sc.add(a1);

    // classical selection model
    var sel = processBlock(4.6, 3.2, 'FEATURE SELECTOR', '#F59E0B', null, true);
    sel.position.set(0, 0.8, 0);
    sel.name = 'selector';
    sc.add(sel);
    sc.add(labelSmall('filters features for this drug class', '#3ea6ff', 36).translateX(0).translateY(-1.9).scale.set(3.8, 0.7, 1));

    // split arrows up/down
    var a2 = arrowBetween(4.2, 1.8, 6.9, 2.5, M.greenWire, 0.2); sc.add(a2);
    var a3 = arrowBetween(4.2, -0.2, 6.9, -1.25, M.greenWire, 0.2); sc.add(a3);

    // classical features (top) — same table as Layer 2 Stage 1
    var cTab = dataTable({
      title: 'CLASSICAL FEATURES',
      color: '#00F0FF',
      headBg: 'rgba(0,240,255,0.10)',
      headers: [['Molecule', ''], ['Act. Energy', '(kJ/mol)'], ['Mol. Weight', '(g/mol)'], ['LogP', '']],
      rows: [
        ['M1', '47.3', '318.4', '3.82'],
        ['M2', '52.1', '286.3', '2.94'],
        ['M3', '44.6', '354.5', '4.21'],
        ['M4', '58.7', '302.4', '3.17']
      ],
      widths: [200, 300, 300, 176]
    });
    cTab.position.set(9.5, 2.5, 0);
    cTab.name = 'cfeatures';
    sc.add(cTab);
    sc.add(labelSmall('stay on local system', '#3ea6ff', 36).translateX(9.5).translateY(4.65).scale.set(3.2, 0.7, 1));

    // quantum features (bottom) — quantum-themed table
    var qTab = dataTable({
      title: 'QUANTUM FEATURES',
      color: '#B388FF',
      headBg: 'rgba(138,43,226,0.10)',
      headers: [['Molecule', ''], ['Charge Distribution', '(e\u207B)'], ['3D Electronic Structure', '(RMSD \u00C5)'], ['HOMO-LUMO Gap', '(eV)']],
      rows: [
        ['M1', '-0.34', '0.14', '4.12'],
        ['M2', '+0.12', '0.21', '3.87'],
        ['M3', '-0.08', '0.09', '5.03'],
        ['M4', '+0.41', '0.17', '4.56']
      ],
      widths: [166, 296, 320, 194]
    });
    qTab.position.set(9.5, -1.25, 0);
    qTab.name = 'qfeatures';
    sc.add(qTab);
    sc.add(labelSmall('sent to IBM quantum computer', '#B388FF', 36).translateX(9.5).translateY(-3.2).scale.set(3.6, 0.7, 1));

    return sc;
  }

  /**
   * Bloch sphere — qubit state visualisation (radius 1.6 ≈ the 5.2 × 3.2
   * box it replaces). Shows the Z axis with |0⟩/|1⟩ superposition markers,
   * wireframe great circles, and a precessing state vector.
   */
  function blochSphere() {
    var g = new THREE.Group();
    var R = 1.6;
    var matSphere = new THREE.LineBasicMaterial({ color: C.brightBlue, transparent: true, opacity: 0.4 });
    var matAxis = new THREE.LineBasicMaterial({ color: C.cyan, transparent: true, opacity: 0.9 });

    function circle(radius, rotX, rotZ) {
      var pts = [];
      for (var i = 0; i <= 48; i++) {
        var a = (i / 48) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * radius, Math.sin(a) * radius, 0));
      }
      var line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), matSphere);
      line.rotation.x = rotX; line.rotation.z = rotZ;
      g.add(line);
    }

    // equator + two meridians
    circle(R, Math.PI / 2, 0);
    circle(R, 0, 0);
    circle(R, 0, Math.PI / 2);

    // vertical Z axis
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, -R - 0.2, 0), new THREE.Vector3(0, R + 0.2, 0)
    ]), matAxis));

    // state vector — precesses around Z
    var sv = new THREE.Group();
    sv.userData.blochSpin = true;
    var tip = new THREE.Vector3(Math.sin(1.1) * R * 0.94, Math.cos(1.1) * R * 0.94, 0);
    sv.add(new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), tip]),
      new THREE.LineBasicMaterial({ color: C.green, transparent: true, opacity: 0.95 })
    ));
    var tipDot = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.SphereGeometry(0.1, 6, 4)),
      new THREE.LineBasicMaterial({ color: C.green, transparent: true, opacity: 0.95 })
    );
    tipDot.position.copy(tip);
    sv.add(tipDot);
    g.add(sv);

    // superposition markers: blue |0⟩ above, purple |1⟩ below
    var up = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.SphereGeometry(0.12, 6, 4)),
      new THREE.LineBasicMaterial({ color: C.brightBlue, transparent: true, opacity: 0.95 })
    );
    up.position.y = R + 0.2;
    g.add(up);
    var dn = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.SphereGeometry(0.12, 6, 4)),
      new THREE.LineBasicMaterial({ color: C.purple, transparent: true, opacity: 0.95 })
    );
    dn.position.y = -R - 0.2;
    g.add(dn);

    var l0 = labelSmall('|0\u27E9', '#3ea6ff', 50);
    l0.position.set(0, R + 0.75, 0); l0.scale.set(1.3, 0.55, 1); g.add(l0);
    var l1 = labelSmall('|1\u27E9', '#B388FF', 50);
    l1.position.set(0, -R - 0.75, 0); l1.scale.set(1.3, 0.55, 1); g.add(l1);

    // click target
    g.add(new THREE.Mesh(new THREE.SphereGeometry(R, 8, 6), M.hit));
    return g;
  }

  // ---- Layer 2, Stage 3 : Qubit Encoding ------------------------------------
  function buildL2S3() {
    var sc = new THREE.Group();
    sc.add(gridFloor(-3));

    // quantum features in — same table as Layer 2 Stage 2
    var qTab = dataTable({
      title: 'QUANTUM FEATURES',
      color: '#B388FF',
      headBg: 'rgba(138,43,226,0.10)',
      headers: [['Molecule', ''], ['Charge Distribution', '(e\u207B)'], ['3D Electronic Structure', '(RMSD \u00C5)'], ['HOMO-LUMO Gap', '(eV)']],
      rows: [
        ['M1', '-0.34', '0.14', '4.12'],
        ['M2', '+0.12', '0.21', '3.87'],
        ['M3', '-0.08', '0.09', '5.03'],
        ['M4', '+0.41', '0.17', '4.56']
      ],
      widths: [166, 296, 320, 194]
    });
    qTab.position.set(-10.5, 0.8, 0);
    qTab.name = 'qfeatures';
    sc.add(qTab);

    var a1 = arrow(3.0, M.greenWire, 0.24); a1.position.set(-6.0, 0.8, 0); sc.add(a1);

    // encoder — Bloch sphere
    var enc = blochSphere();
    enc.position.set(-1.5, 0.8, 0);
    enc.name = 'encoder';
    sc.add(enc);
    sc.add(labelSmall('QUBIT ENCODING', '#8A2BE2', 55).translateX(-1.5).translateY(3.55));
    sc.add(labelSmall('angle · amplitude · IQP', '#B388FF', 38).translateX(-1.5).translateY(-1.9).scale.set(3.4, 0.7, 1));

    var a2 = arrow(3.2, M.greenWire, 0.24); a2.position.set(3.4, 0.8, 0); sc.add(a2);    // qubit visual (ring of qubits with superposition + entanglement)
    var qGrp = new THREE.Group();
    qGrp.name = 'qubits';
    qGrp.position.set(9.5, 0.8, 0);
    var qn = 8, qr = 1.6;
    var qPositions = [];
    for (var i = 0; i < qn; i++) {
      var qa = (i / qn) * Math.PI * 2;
      var qpos = new THREE.Group();
      qpos.position.set(Math.cos(qa) * qr, Math.sin(qa) * qr * 0.6, Math.sin(qa) * qr);
      qpos.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.SphereGeometry(0.16, 8, 6)), M.brightPurple));
      var cloud = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), M.purpleFill);
      cloud.userData.cloudPulse = true; cloud.userData.cloudIdx = i;
      qpos.add(cloud);
      // superposition: blue dot above, purple dot below each qubit
      var dotUp = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.SphereGeometry(0.1, 6, 4)),
        new THREE.LineBasicMaterial({ color: C.brightBlue, transparent: true, opacity: 0.95 })
      );
      dotUp.position.y = 0.7;
      qpos.add(dotUp);
      var dotDn = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.SphereGeometry(0.1, 6, 4)),
        new THREE.LineBasicMaterial({ color: C.purple, transparent: true, opacity: 0.95 })
      );
      dotDn.position.y = -0.7;
      qpos.add(dotDn);
      qGrp.add(qpos);
      qPositions.push(qpos.position.clone());
    }

    // entanglement lines interconnecting the qubits (ring + cross pairs)
    var entMat = new THREE.LineBasicMaterial({ color: C.brightPurple, transparent: true, opacity: 0.55 });
    for (var e = 0; e < qn; e++) {
      var ringA = qPositions[e];
      var ringB = qPositions[(e + 1) % qn];
      var ringLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([ringA, ringB]), entMat
      );
      ringLine.userData.entangle = true;
      qGrp.add(ringLine);
      if (e < qn / 2) {
        var crossLine = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints([qPositions[e], qPositions[e + qn / 2]]), entMat
        );
        crossLine.userData.entangle = true;
        qGrp.add(crossLine);
      }
    }

    // orbit guide circle
    var ringGeo = new THREE.BufferGeometry();
    var pts = [];
    for (var j = 0; j <= 32; j++) {
      var ra = (j / 32) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(ra) * qr, Math.sin(ra) * qr * 0.6, Math.sin(ra) * qr));
    }
    ringGeo.setFromPoints(pts);
    var orbitRing = new THREE.Line(ringGeo, new THREE.LineBasicMaterial({ color: C.brightPurple, transparent: true, opacity: 0.35 }));
    qGrp.add(orbitRing);
    sc.add(qGrp);
    sc.add(labelSmall('QUBITS', '#B388FF', 55).translateX(9.5).translateY(3.0));
    sc.add(labelSmall('entanglement · superposition', '#B388FF', 34).translateX(9.5).translateY(-1.9).scale.set(3.4, 0.65, 1));
    sc.add(labelSmall('8 shown for clarity', '#3ea6ff', 34).translateX(9.5).translateY(-2.6).scale.set(3.0, 0.65, 1));

    return sc;
  }

  // ---- Layer 3, Stage 1 : Classical Analysis --------------------------------
  function buildL3S1() {
    var sc = new THREE.Group();
    sc.add(gridFloor(-3));

    // classical features — same table as Layer 2
    var cfTab = dataTable({
      title: 'CLASSICAL FEATURES',
      color: '#00F0FF',
      headBg: 'rgba(0,240,255,0.10)',
      headers: [['Molecule', ''], ['Act. Energy', '(kJ/mol)'], ['Mol. Weight', '(g/mol)'], ['LogP', '']],
      rows: [
        ['M1', '47.3', '318.4', '3.82'],
        ['M2', '52.1', '286.3', '2.94'],
        ['M3', '44.6', '354.5', '4.21'],
        ['M4', '58.7', '302.4', '3.17']
      ],
      widths: [200, 300, 300, 176]
    });
    cfTab.position.set(-10.5, 0.8, 0);
    cfTab.name = 'cfeatures';
    sc.add(cfTab);

    var a1 = arrow(3.0, M.greenWire, 0.24); a1.position.set(-6.0, 0.8, 0); sc.add(a1);

    // classical model on our system
    var cm = processBlock(5.0, 3.4, 'CLASSICAL MODEL', '#00F0FF', null, true);
    cm.position.set(-1.5, 0.8, 0);
    cm.name = 'cmodel';
    sc.add(cm);
    sc.add(labelSmall('XGBoost / RF / ChemProp', '#3ea6ff', 36).translateX(-1.5).translateY(-2.1).scale.set(3.4, 0.7, 1));

    var a2 = arrow(3.2, M.greenWire, 0.24); a2.position.set(3.4, 0.8, 0); sc.add(a2);

    // score output — ranked bars (same as Layer 1 Stage 2)
    var score = rankList(9.5, 0.4);
    score.name = 'cscore';
    sc.add(score);
    sc.add(labelSmall('CLASSICAL SCORE', '#22C55E', 55).translateX(9.5).translateY(2.6));
    sc.add(labelSmall('drug-likeness score per compound', '#22C55E', 36).translateX(9.5).translateY(-2.0).scale.set(3.8, 0.7, 1));

    return sc;
  }

  // ---- Layer 3, Stage 2 : Quantum Analysis ----------------------------------
  function buildL3S2() {
    var sc = new THREE.Group();
    sc.add(gridFloor(-3));

    // quantum features — same table as Layer 2
    var qTab = dataTable({
      title: 'QUANTUM FEATURES',
      color: '#B388FF',
      headBg: 'rgba(138,43,226,0.10)',
      headers: [['Molecule', ''], ['Charge Distribution', '(e\u207B)'], ['3D Electronic Structure', '(RMSD \u00C5)'], ['HOMO-LUMO Gap', '(eV)']],
      rows: [
        ['M1', '-0.34', '0.14', '4.12'],
        ['M2', '+0.12', '0.21', '3.87'],
        ['M3', '-0.08', '0.09', '5.03'],
        ['M4', '+0.41', '0.17', '4.56']
      ],
      widths: [166, 296, 320, 194]
    });
    qTab.position.set(-11.5, 0.8, 0);
    qTab.name = 'qfeatures';
    sc.add(qTab);

    var a1 = arrow(2.6, M.greenWire, 0.22); a1.position.set(-7.3, 0.8, 0); sc.add(a1);

    // WiFi (internet to IBM cloud)
    var wifi = createWiFiGroup('wifi');
    wifi.position.set(-4.8, 0.8, 0);
    sc.add(wifi);
    sc.add(labelSmall('IBM Quantum Cloud', '#3ea6ff', 36).translateX(-4.8).translateY(-1.6).scale.set(3.0, 0.7, 1));

    var a2 = arrow(2.4, M.greenWire, 0.22); a2.position.set(-2.6, 0.8, 0); sc.add(a2);

    // IBM quantum chip with qubits + entanglement
    var qc = new THREE.Group();
    qc.name = 'quantum';
    qc.position.set(2.5, 0.8, 0);

    var chip = wireBox(5.2, 0.3, 3.8, M.brightWire);
    chip.position.y = -1.4;
    qc.add(chip);

    var qubitCount = 8, qRadius = 1.7;
    var qubits = [];
    for (var qi = 0; qi < qubitCount; qi++) {
      var qa = (qi / qubitCount) * Math.PI * 2;
      var qx = Math.cos(qa) * qRadius, qz = Math.sin(qa) * qRadius;
      var qg = new THREE.Group();
      qg.position.set(qx, -0.4, qz);
      qg.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.SphereGeometry(0.15, 8, 6)), M.brightPurple));      var cloud = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), M.purpleFill);
      cloud.userData.cloudPulse = true;
      cloud.userData.cloudIdx = qi;
      qg.add(cloud);
      // superposition: blue dot above, purple dot below each qubit
      var dotUp = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.SphereGeometry(0.1, 6, 4)),
        new THREE.LineBasicMaterial({ color: C.brightBlue, transparent: true, opacity: 0.95 })
      );
      dotUp.position.y = 0.7;
      qg.add(dotUp);
      var dotDn = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.SphereGeometry(0.1, 6, 4)),
        new THREE.LineBasicMaterial({ color: C.purple, transparent: true, opacity: 0.95 })
      );
      dotDn.position.y = -0.7;
      qg.add(dotDn);
      qc.add(qg);
      qubits.push({ x: qx, z: qz });
    }
    // entanglement links
    var entMat = new THREE.LineBasicMaterial({ color: C.brightPurple, transparent: true, opacity: 0.55 });
    for (var ei = 0; ei < qubitCount; ei++) {
      var a = qubits[ei], b = qubits[(ei + 1) % qubitCount];
      var geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(a.x, -0.4, a.z), new THREE.Vector3(b.x, -0.4, b.z)]);
      var line = new THREE.Line(geo, entMat);
      line.userData.entangle = true;
      qc.add(line);
    }
    for (var ci = 0; ci < qubitCount / 2; ci++) {
      var pa = qubits[ci], pb = qubits[ci + qubitCount / 2];
      var cg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(pa.x, -0.4, pa.z), new THREE.Vector3(pb.x, -0.4, pb.z)]);
      var cl = new THREE.Line(cg, entMat);
      cl.userData.entangle = true;
      qc.add(cl);
    }
    sc.add(qc);
    sc.add(labelSmall('IBM QUANTUM COMPUTER', '#EF4444', 55).translateX(2.5).translateY(2.4));
    sc.add(labelSmall('superposition + entanglement', '#B388FF', 36).translateX(4.5).translateY(-3.0).scale.set(3.6, 0.7, 1));

    var a3 = arrow(2.6, M.greenWire, 0.22); a3.position.set(7.0, 0.8, 0); sc.add(a3);

    // quantum score output — ranked bars (same as Layer 1 Stage 2)
    var qs = rankList(11.3, 0.4);
    qs.name = 'qscore';
    sc.add(qs);
    sc.add(labelSmall('QUANTUM SCORE', '#22C55E', 55).translateX(11.3).translateY(2.6));

    return sc;
  }

  // ---- Layer 3, Stage 3 : Final Result --------------------------------------
  function buildL3S3() {
    var sc = new THREE.Group();
    sc.add(gridFloor(-3));

    // classical score input (top-left) — ranked bars (same as Layer 3 Stage 1)
    var cs = rankList(-10, 2.6);
    cs.name = 'cscore';
    sc.add(cs);
    sc.add(labelSmall('CLASSICAL SCORE', '#22C55E', 55).translateX(-10).translateY(4.0));

    // quantum score input (bottom-left) — ranked bars (same as Layer 3 Stage 2)
    var qs = rankList(-10, -1.5);
    qs.name = 'qscore';
    sc.add(qs);
    sc.add(labelSmall('QUANTUM SCORE', '#22C55E', 55).translateX(-10).translateY(-0.1));

    // merge arrows
    var a1 = arrowBetween(-7.6, 2.6, -3.5, 1.0, M.greenWire, 0.2); sc.add(a1);
    var a2 = arrowBetween(-7.6, -1.5, -3.5, -0.4, M.greenWire, 0.2); sc.add(a2);

    // combiner
    var comb = processBlock(4.6, 3.0, 'SCORE COMBINATION', '#F59E0B', null, true);
    comb.position.set(0, 0.5, 0);
    comb.name = 'combine';
    sc.add(comb);
    sc.add(labelSmall('weighted confidence per molecule', '#3ea6ff', 36).translateX(0).translateY(-2.1).scale.set(3.8, 0.7, 1));

    var a3 = arrow(3.2, M.greenWire, 0.24); a3.position.set(4.6, 0.5, 0); sc.add(a3);

    // final ranked list
    var rl = rankList(10.5, 0.2);
    sc.add(rl);
    sc.add(labelSmall('FINAL RANKED LIST', '#22C55E', 60).translateX(10.5).translateY(2.8));
    sc.add(labelSmall('top drug candidates', '#22C55E', 36).translateX(10.5).translateY(-2.8).scale.set(3.2, 0.7, 1));

    return sc;
  }

  // ─── Builder dispatch ──────────────────────────────────────────────────────
  var BUILDERS = [
    [buildL1S1, buildL1S2],
    [buildL2S1, buildL2S2, buildL2S3],
    [buildL3S1, buildL3S2, buildL3S3]
  ];

  function buildCurrent() {
    return BUILDERS[layer][stage]();
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  UI / NAVIGATION
  // ═══════════════════════════════════════════════════════════════════════════

  function updateUI() {
    var L = LAYERS[layer];
    var S = L.stages[stage];

    var lt = document.getElementById('qviz-layer-text');
    if (lt) lt.textContent = 'Layer ' + (layer + 1) + ' — ' + L.name;

    // dots
    var dots = document.querySelectorAll('.qviz-dot');
    dots.forEach(function (d, i) { d.classList.toggle('active', i === layer); });

    // stage label + title
    var sl = document.getElementById('qviz-stage-label');
    if (sl) sl.textContent = 'Stage ' + (stage + 1) + ' of ' + L.stages.length;
    var st = document.getElementById('qviz-stage-title');
    if (st) st.textContent = S.title;

    // description
    var sd = document.getElementById('qviz-stage-desc');
    if (sd) sd.textContent = S.desc;

    // arrows
    var prev = document.getElementById('qviz-prev-stage');
    if (prev) prev.classList.toggle('disabled', stage === 0);
    var next = document.getElementById('qviz-next-stage');
    if (next) next.classList.toggle('disabled', stage >= L.stages.length - 1);

    // deeper / up
    var deeper = document.getElementById('qviz-go-deeper');
    if (deeper) deeper.classList.toggle('hidden', layer >= LAYERS.length - 1);
    var up = document.getElementById('qviz-go-up');
    if (up) up.classList.toggle('hidden', layer === 0);
  }

  function reloadScene() {
    if (currentSceneGroup) {
      scene.remove(currentSceneGroup);
      currentSceneGroup = null;
    }
    currentSceneGroup = buildCurrent();
    scene.add(currentSceneGroup);
    updateUI();
    hideInfo();

    // subtle camera reset so the new stage frames nicely
    autoRotateAngle = autoRotateAngle; // keep rotation flowing
    zoomTarget = null;
  }

  function goToLayer(newLayer) {
    if (newLayer < 0 || newLayer >= LAYERS.length) return;
    layer = newLayer;
    stage = 0;
    reloadScene();
  }

  function goToStage(newStage) {
    var max = LAYERS[layer].stages.length;
    if (newStage < 0 || newStage >= max) return;
    stage = newStage;
    reloadScene();
  }

  function bindNav() {
    var deeper = document.getElementById('qviz-go-deeper');
    if (deeper) deeper.addEventListener('click', function () { goToLayer(layer + 1); });

    var up = document.getElementById('qviz-go-up');
    if (up) up.addEventListener('click', function () { goToLayer(layer - 1); });

    var prev = document.getElementById('qviz-prev-stage');
    if (prev) prev.addEventListener('click', function () { goToStage(stage - 1); });

    var next = document.getElementById('qviz-next-stage');
    if (next) next.addEventListener('click', function () { goToStage(stage + 1); });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  INIT
  // ═══════════════════════════════════════════════════════════════════════════

  function init() {
    var canvas = document.getElementById('qviz-canvas');
    if (!canvas) return;

    var container = document.getElementById('qviz-container');
    var w = container.clientWidth;
    var h = container.clientHeight;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050810);

    camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 200);
    camera.position.set(0, 7, 22);
    camera.lookAt(0, 0, 0);

    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h, false);

    controls = new THREE.OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 6;
    controls.maxDistance = 40;
    controls.maxPolarAngle = Math.PI * 0.82;
    controls.minPolarAngle = Math.PI * 0.1;
    controls.autoRotate = false;
    controls.zoomSpeed = 0;
    controls.enabled = false;

    raycaster = new THREE.Raycaster();
    mouse = new THREE.Vector2();

    // build first scene
    currentSceneGroup = buildCurrent();
    scene.add(currentSceneGroup);
    updateUI();

    // Events
    canvas.addEventListener('pointerdown', onPointerDown, { passive: true });
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointermove', onPointerMove, { passive: true });
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('touchstart', onTouchStart, { passive: true });
    canvas.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('resize', onResize, { passive: true });

    var dragBtn = document.getElementById('qviz-drag-btn');
    if (dragBtn) dragBtn.addEventListener('click', toggleDragMode);

    var fsBtn = document.getElementById('qviz-fullscreen-btn');
    if (fsBtn) fsBtn.addEventListener('click', exitDragMode);

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && dragMode) exitDragMode();
      if (transitioning) return;
      if (e.key === 'ArrowRight') goToStage(stage + 1);
      if (e.key === 'ArrowLeft') goToStage(stage - 1);
      if (e.key === 'ArrowDown') goToLayer(layer + 1);
      if (e.key === 'ArrowUp') goToLayer(layer - 1);
    });

    bindNav();
    animate();
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  ANIMATION LOOP
  // ═══════════════════════════════════════════════════════════════════════════

  function animate() {
    requestAnimationFrame(animate);
    if (document.hidden) return;

    var t = performance.now() * 0.001;

    if (!dragMode) {
      autoRotateAngle += 0.004;
      var dist = 22, camY = 7;
      camera.position.set(Math.sin(autoRotateAngle) * dist, camY, Math.cos(autoRotateAngle) * dist);
      camera.lookAt(0, 0, 0);
    }

    if (zoomTarget) {
      camera.position.lerp(zoomTarget, 0.12);
      if (camera.position.distanceTo(zoomTarget) < 0.05) zoomTarget = null;
    }

    if (currentSceneGroup) {
      currentSceneGroup.traverse(function (o) {
        if (o.userData && o.userData.cloudPulse) {
          var s = 0.85 + Math.sin(t * 2.5 + o.userData.cloudIdx * 0.8) * 0.2;
          o.scale.set(s, s, s);
        }
        if (o.userData && o.userData.entangle) {
          o.material.opacity = 0.35 + Math.sin(t * 3 + o.position.x) * 0.25;
        }
        if (o.userData && o.userData.pulse) {
          var ps = 0.85 + Math.sin(t * 3.5 + o.userData.idx * 1.2) * 0.18;
          o.scale.set(ps, ps, ps);
        }
        if (o.userData && o.userData.orbitMol) {
          var c = o.userData.molCenter;
          var ma = t * 0.8 + (o.userData.molIdx / 6) * Math.PI * 2;
          o.position.set(Math.cos(ma) * 1.8, Math.sin(ma * 1.5) * 1.2, Math.sin(ma) * 1.2);
        }
        // neuron pulse
        if (o.userData && o.userData.neuronPulse) {
          var ns = 0.8 + Math.sin(t * 3 + o.userData.neuronIdx * 1.3) * 0.3;
          o.scale.set(ns, ns, ns);
        }
      });
      // Dyson sphere: gentle zoom in/out, never exceeding original box size
      currentSceneGroup.traverse(function (o) {
        if (o.userData && o.userData.dysonPulse) {
          var base = o.userData.dysonBase;
          var max = o.userData.dysonMax;
          var k = (Math.sin(t * 1.2) + 1) / 2; // 0..1
          var s = base + (max - base) * k;
          o.scale.set(s, s, s);
        }
        if (o.userData && o.userData.dysonSpin !== undefined) {
          o.rotation.z = t * (0.3 + o.userData.dysonSpin * 0.15);
        }
        // atom: orbital clouds spin
        if (o.userData && o.userData.atomSpin) {
          o.rotation.y = t * 0.35;
          o.rotation.x = Math.sin(t * 0.4) * 0.3;
        }
        // Bloch sphere: state vector precesses around Z
        if (o.userData && o.userData.blochSpin) {
          o.rotation.y = t * 0.7;
        }
      });
      // atom: electrons orbit along their rings
      currentSceneGroup.traverse(function (o) {
        if (o.userData && o.userData.electron) {
          var ei = o.userData.eIdx;
          var ea = t * (1.5 + ei * 0.4) + ei * 2.1;
          // ring orientation matches ring.rotation set at build time
          var rx = (ei / 3) * Math.PI;
          var rz = (ei / 3) * Math.PI * 0.6;
          var px = Math.cos(ea) * 2.1, pz = Math.sin(ea) * 2.1, py = 0;
          // rotate X then Z (same order applied to the ring)
          var y1 = py * Math.cos(rx) - pz * Math.sin(rx);
          var z1 = py * Math.sin(rx) + pz * Math.cos(rx);
          var x2 = px * Math.cos(rz) - y1 * Math.sin(rz);
          var y2 = px * Math.sin(rz) + y1 * Math.cos(rz);
          o.position.set(x2, y2, z1);
        }
      });
    }

    if (controls.enabled) controls.update();
    renderer.render(scene, camera);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  DRAG MODE
  // ═══════════════════════════════════════════════════════════════════════════

  function toggleDragMode() { dragMode ? exitDragMode() : enterDragMode(); }

  function enterDragMode() {
    dragMode = true;
    var c = document.getElementById('qviz-container');
    var d = document.getElementById('qviz-drag-btn');
    var f = document.getElementById('qviz-fullscreen-btn');
    if (c) c.classList.add('cviz-fullscreen');
    if (d) { d.classList.add('active'); d.style.display = 'none'; }
    if (f) f.classList.add('visible');
    controls.target.set(0, 0, 0);
    controls.enabled = true;
    onResize();
  }

  function exitDragMode() {
    dragMode = false;
    var c = document.getElementById('qviz-container');
    var d = document.getElementById('qviz-drag-btn');
    var f = document.getElementById('qviz-fullscreen-btn');
    if (c) c.classList.remove('cviz-fullscreen');
    if (d) { d.classList.remove('active'); d.style.display = ''; }
    if (f) f.classList.remove('visible');
    controls.enabled = false;
    autoRotateAngle = Math.atan2(camera.position.x, camera.position.z);
    zoomTarget = null;
    onResize();
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  FOCAL ZOOM
  // ═══════════════════════════════════════════════════════════════════════════

  function onWheel(e) {
    if (!dragMode) return;
    e.preventDefault(); e.stopPropagation();
    var canvas = renderer.domElement;
    var rect = canvas.getBoundingClientRect();
    var mx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    var my = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(new THREE.Vector2(mx, my), camera);
    var hits = raycaster.intersectObjects(scene.children, true);
    var focal = hits.length > 0 ? hits[0].point.clone() : new THREE.Vector3(0, 0, 0);
    var zf = e.deltaY > 0 ? 1.06 : 1 / 1.06;
    var cd = camera.position.distanceTo(focal);
    var nd = Math.max(controls.minDistance, Math.min(controls.maxDistance, cd * zf));
    var dir = new THREE.Vector3().subVectors(camera.position, focal).normalize();
    zoomTarget = focal.clone().add(dir.multiplyScalar(nd));
  }

  var pinchStartDist = 0;

  function onTouchStart(e) {
    if (!dragMode) return;
    if (e.touches.length === 2) {
      var dx = e.touches[0].clientX - e.touches[1].clientX;
      var dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartDist = Math.sqrt(dx * dx + dy * dy);
    }
  }

  function onTouchMove(e) {
    if (!dragMode) return;
    if (e.touches.length === 2) {
      e.preventDefault();
      var dx = e.touches[0].clientX - e.touches[1].clientX;
      var dy = e.touches[0].clientY - e.touches[1].clientY;
      var dist = Math.sqrt(dx * dx + dy * dy);
      if (pinchStartDist > 0) {
        var sf = pinchStartDist / dist;
        var midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        var midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        var canvas = renderer.domElement;
        var rect = canvas.getBoundingClientRect();
        var tm = new THREE.Vector2(((midX - rect.left) / rect.width) * 2 - 1, -((midY - rect.top) / rect.height) * 2 + 1);
        raycaster.setFromCamera(tm, camera);
        var hits = raycaster.intersectObjects(scene.children, true);
        var focal = hits.length > 0 ? hits[0].point.clone() : new THREE.Vector3(0, 0, 0);
        var cd = camera.position.distanceTo(focal);
        var nd = Math.max(controls.minDistance, Math.min(controls.maxDistance, cd * sf));
        var dir = new THREE.Vector3().subVectors(camera.position, focal).normalize();
        zoomTarget = focal.clone().add(dir.multiplyScalar(nd));
        pinchStartDist = dist;
      }
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  POINTER / INFO
  // ═══════════════════════════════════════════════════════════════════════════

  var infoData = {
    qnn:         { title: 'Hybrid QNN Classifier',  desc: 'A variational quantum-classical model (PennyLane): a quantum feature map encodes molecules, a trainable ansatz learns the decision boundary, and parameter-shift rules optimise it.' },
    trained:     { title: 'Trained Model',           desc: 'The learned decision boundary — a mathematical description of what an active cancer drug looks like in feature space.' },
    input:       { title: 'Candidate Molecules',     desc: 'A set of unseen molecules with SMILES strings that need to be screened for activity in the trained drug category.' },
    smiles:      { title: 'SMILES Strings',          desc: 'Line notation for molecular structures — the raw input format pulled from the ChEMBL bioactivity database.' },
    rdkit:       { title: 'RDKit Featurization',     desc: 'Converts SMILES into numerical descriptors: Morgan/ECFP fingerprints for 2D Data, and ETKDG, MMFF94 for 3D data.' },
    coords:      { title: '3D Data',                 desc: 'The preserved 3D electronic structure — atomic positions and orbital clouds, required by the quantum computer to represent spatial bonding relationships.' },
    numerical:   { title: 'Classical Features',       desc: 'Numerical descriptors such as Activation Energy = 47.3 kJ/mol and Molecular Weight = 318.4 g/mol.' },
    fmatrix:     { title: 'Feature Matrix',          desc: 'The full matrix of descriptors produced by featurization, before relevance filtering.' },
    selector:    { title: 'Feature Selector',        desc: 'A classical model that keeps only the features relevant to the target drug class, then splits them into classical and quantum subsets.' },
    cfeatures:   { title: 'Classical Features',      desc: 'Descriptors processed locally — no quantum resource needed for these.' },
    qfeatures:   { title: 'Quantum Features',        desc: 'The subset of features that benefit from quantum representation — encoded onto qubits and sent to the IBM quantum computer.' },
    encoder:     { title: 'Qubit Encoder',           desc: 'Maps classical feature vectors onto quantum states using angle, amplitude, or IQP encoding schemes, compressing up to 30 dimensions onto ~30 qubits.' },
    qubits:      { title: 'Qubit Register',          desc: 'The quantum register: superposition lets ~30 qubits represent an exponential number of molecular states at once.' },
    cmodel:      { title: 'Classical Model',         desc: 'Runs on our local system (XGBoost / Random Forest / ChemProp). Analyses classical descriptors and scores each compound.' },
    cscore:      { title: 'Classical Score',         desc: 'The local model\'s drug-likeness confidence for each candidate compound.' },
    quantum:     { title: 'IBM Quantum Computer',    desc: 'The variational circuit executes on IBM quantum hardware. Superposition explores vast molecular spaces; entanglement captures the dependency between bonded atoms.' },
    qscore:      { title: 'Quantum Score',           desc: 'The quantum model\'s confidence for each candidate, reflecting patterns classical models may miss.' },
    combine:     { title: 'Score Combination',       desc: 'Classical and quantum scores are merged into a single weighted confidence value per molecule.' },
    wifi:        { title: 'Cloud Link',              desc: 'Encoded quantum features travel over the internet to the IBM Quantum Cloud (Sherbrooke / Brisbane, Eagle-class, 127 qubits).' },
  };

  function onPointerDown(e) { clickStart.x = e.clientX; clickStart.y = e.clientY; }

  function onPointerUp(e) {
    var dx = e.clientX - clickStart.x, dy = e.clientY - clickStart.y;
    if (Math.sqrt(dx * dx + dy * dy) > 8) return;
    var canvas = renderer.domElement;
    var rect = canvas.getBoundingClientRect();
    mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(mouse, camera);
    var hits = raycaster.intersectObjects(scene.children, true);
    for (var i = 0; i < hits.length; i++) {
      var o = hits[i].object;
      while (o && !o.name) o = o.parent;
      var n = o && o.name;
      if (n && infoData[n]) { showInfo(infoData[n]); return; }
    }
    hideInfo();
  }

  function onPointerMove(e) {
    var canvas = renderer.domElement;
    var rect = canvas.getBoundingClientRect();
    mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(mouse, camera);
    var hits = raycaster.intersectObjects(scene.children, true);
    var hovering = false;
    for (var i = 0; i < hits.length; i++) {
      var o = hits[i].object;
      while (o && !o.name) o = o.parent;
      var n = o && o.name;
      if (n && infoData[n]) { hovering = true; break; }
    }
    canvas.style.cursor = hovering ? 'pointer' : (dragMode ? 'grab' : 'default');
  }

  function showInfo(d) {
    var panel = document.getElementById('qviz-info');
    if (!panel) return;
    panel.querySelector('h4').textContent = d.title;
    panel.querySelector('p').textContent = d.desc;
    panel.classList.add('visible');
  }

  function hideInfo() {
    var panel = document.getElementById('qviz-info');
    if (panel) panel.classList.remove('visible');
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  RESIZE / BOOT
  // ═══════════════════════════════════════════════════════════════════════════

  function onResize() {
    var c = document.getElementById('qviz-container');
    if (!c) return;
    var w = c.clientWidth, h = c.clientHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
