import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const SQRT3 = Math.sqrt(3);
const SIZE = 1.04;
const HEIGHT = .27;
const CAP_HEIGHT = .068;

function roundedHexShape(radius, corner = .12) {
  const vertices = Array.from({ length: 6 }, (_, i) => { const angle = Math.PI / 6 + i * Math.PI / 3; return new THREE.Vector2(Math.cos(angle) * radius, Math.sin(angle) * radius); });
  const shape = new THREE.Shape();
  vertices.forEach((vertex, i) => {
    const previous = vertices[(i + 5) % 6]; const next = vertices[(i + 1) % 6];
    const edge = vertex.distanceTo(previous); const t = Math.min(.34, corner / edge);
    const start = vertex.clone().lerp(previous, t); const end = vertex.clone().lerp(next, t);
    if (i === 0) shape.moveTo(start.x, start.y); else shape.lineTo(start.x, start.y);
    shape.quadraticCurveTo(vertex.x, vertex.y, end.x, end.y);
  });
  shape.closePath(); return shape;
}

function layerGeometry(radius, depth, corner, bevel) {
  const geometry = new THREE.ExtrudeGeometry(roundedHexShape(radius, corner), { depth, steps: 1, bevelEnabled: true, bevelSegments: 4, bevelSize: bevel, bevelThickness: bevel * .8, curveSegments: 4 });
  geometry.translate(0, 0, -depth / 2);
  geometry.rotateX(-Math.PI / 2);
  geometry.computeVertexNormals();
  return geometry;
}

function contactShadowTexture() {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 128;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(64, 64, 10, 64, 64, 60);
  gradient.addColorStop(0, 'rgba(46,37,27,.34)'); gradient.addColorStop(.52, 'rgba(46,37,27,.12)'); gradient.addColorStop(1, 'rgba(46,37,27,0)');
  context.fillStyle = gradient; context.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; return texture;
}

function fiberAlbedoTexture() {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256;
  const context = canvas.getContext('2d');
  context.fillStyle = '#d8d3c8'; context.fillRect(0, 0, 256, 256);
  let seed = 104729;
  const random = () => ((seed = seed * 16807 % 2147483647) - 1) / 2147483646;
  for (let i = 0; i < 1900; i += 1) {
    const value = Math.round(175 + random() * 58);
    context.fillStyle = `rgba(${value},${value},${value},${.045 + random() * .095})`;
    const x = random() * 256; const y = random() * 256; const length = 1 + random() * 8;
    context.fillRect(x, y, length, random() < .86 ? .55 : 1.1);
  }
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.repeat.set(1.15, 1.15); return texture;
}

function axial(q, r, y = HEIGHT / 2) {
  return new THREE.Vector3(SIZE * SQRT3 * (q + r / 2), y, SIZE * 1.5 * r);
}

function semanticLift(cell) {
  return THREE.MathUtils.clamp((Number(cell?.fields?.energy) - 20) / 80, 0, 1) * .09;
}

function basePosition(cell) {
  return axial(cell.q, cell.r, HEIGHT / 2 + semanticLift(cell));
}

function capPosition(cell) {
  return axial(cell.q, cell.r, HEIGHT + CAP_HEIGHT / 2 + .012 + semanticLift(cell));
}

function cubeRound(q, r) {
  const x = q; const z = r; const y = -x - z;
  let rx = Math.round(x); let ry = Math.round(y); let rz = Math.round(z);
  const xd = Math.abs(rx - x); const yd = Math.abs(ry - y); const zd = Math.abs(rz - z);
  if (xd > yd && xd > zd) rx = -ry - rz; else if (yd > zd) ry = -rx - rz; else rz = -rx - ry;
  return { q: rx, r: rz };
}

function worldAxial(x, z) {
  return cubeRound((SQRT3 / 3 * x - z / 3) / SIZE, (2 / 3 * z) / SIZE);
}

function hull(points) {
  if (points.length < 3) return points;
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower = [];
  for (const p of sorted) { while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), p) <= 0) lower.pop(); lower.push(p); }
  const upper = [];
  for (const p of sorted.toReversed()) { while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), p) <= 0) upper.pop(); upper.push(p); }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

function expanded(points, padding = 1.1) {
  const center = points.reduce((sum, p) => ({ x: sum.x + p.x, y: sum.y + p.y }), { x: 0, y: 0 });
  center.x /= points.length || 1; center.y /= points.length || 1;
  return points.map((p) => { const dx = p.x - center.x; const dy = p.y - center.y; const d = Math.hypot(dx, dy) || 1; return { x: p.x + dx / d * padding, y: p.y + dy / d * padding }; });
}

function smoothClosed(points, iterations = 2) {
  let result = points;
  for (let pass = 0; pass < iterations; pass += 1) {
    result = result.flatMap((point, index) => {
      const next = result[(index + 1) % result.length];
      return [
        { x: point.x * .75 + next.x * .25, y: point.y * .75 + next.y * .25 },
        { x: point.x * .25 + next.x * .75, y: point.y * .25 + next.y * .75 },
      ];
    });
  }
  return result;
}

function withColor(geometry, color) {
  const rgb = new THREE.Color(color); const values = new Float32Array(geometry.attributes.position.count * 3);
  for (let i = 0; i < geometry.attributes.position.count; i += 1) { values[i * 3] = rgb.r; values[i * 3 + 1] = rgb.g; values[i * 3 + 2] = rgb.b; }
  geometry.setAttribute('color', new THREE.BufferAttribute(values, 3)); return geometry;
}

export class HexMapThreeView {
  constructor({ canvas, labels, confirmBar, onSelect, onDragStart, onMove, onUnavailable }) {
    this.canvas = canvas;
    this.labels = labels;
    this.onSelect = onSelect;
    this.onDragStart = onDragStart;
    this.onMove = onMove;
    this.onUnavailable = onUnavailable;
    this.confirmBar = confirmBar;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#eee8dc');
    this.scene.fog = new THREE.FogExp2('#eee8dc', .006);
    this.camera = new THREE.OrthographicCamera(-14, 14, 9, -9, .1, 100);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, innerWidth < 700 ? 1.25 : 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = .92;
    this.controls = new MapControls(this.camera, canvas);
    this.controls.enableRotate = false;
    this.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches || new URLSearchParams(location.search).get('qa') === 'reduced-motion';
    this.canvas.dataset.motion = this.reducedMotion ? 'reduced' : 'full';
    this.controls.enableDamping = !this.reducedMotion;
    this.controls.dampingFactor = .08;
    this.controls.minZoom = .2;
    this.controls.maxZoom = 2.5;
    this.handleControlsChange = () => this.invalidate();
    this.controls.addEventListener('change', this.handleControlsChange);
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.worldPoint = new THREE.Vector3();
    this.tileMeshes = [];
    this.frame = 0;
    this.active = false;
    this.interactive = true;
    this.drag = null;
    this.suppressClick = false;
    this.mapSignature = '';
    this.selectedId = null;
    this.renderDurations = [];
    this.frameLatencies = [];
    this.resetCamera();
    const loader = new THREE.TextureLoader();
    this.normalMap = loader.load('./assets/materials/book-pattern/book_pattern_nor_gl_1k.jpg', () => this.invalidate());
    this.fiberMap = fiberAlbedoTexture();
    this.contactShadowMap = contactShadowTexture();
    for (const texture of [this.normalMap]) {
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.repeat.set(1.65, 1.65); texture.colorSpace = THREE.NoColorSpace;
      texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    }
    this.addEnvironment();
    this.handlers = {
      click: (event) => this.pick(event),
      pointerdown: (event) => this.pointerDown(event),
      pointermove: (event) => this.pointerMove(event),
      pointerup: (event) => this.pointerUp(event),
      pointercancel: () => this.cancelMove(),
      contextlost: (event) => { event.preventDefault(); this.canvas.dataset.context = 'lost'; this.setActive(false); this.onUnavailable?.('context-lost'); },
      contextrestored: () => { this.canvas.dataset.context = 'restored'; },
      visibilitychange: () => { this.active = this.requestedActive && !document.hidden; if (this.active) { this.resize(); this.invalidate(); } },
      cancel: () => { if (this.drag) this.canvas.dataset.lastInteraction = `cancel:${this.drag.cell.id}`; this.cancelMove(); },
      confirm: () => this.confirmMove(),
    };
    for (const type of ['click', 'pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'webglcontextlost', 'webglcontextrestored']) canvas.addEventListener(type, this.handlers[type.replace('webgl', '')]);
    this.cancelButton = confirmBar?.querySelector('[data-three-cancel]'); this.confirmButton = confirmBar?.querySelector('[data-three-confirm]');
    this.cancelButton?.addEventListener('click', this.handlers.cancel);
    this.confirmButton?.addEventListener('click', this.handlers.confirm);
    document.addEventListener('visibilitychange', this.handlers.visibilitychange);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas.parentElement);
  }

  addEnvironment() {
    this.scene.add(new THREE.AmbientLight('#fff7ea', .24));
    this.scene.add(new THREE.HemisphereLight('#fffaf0', '#736c60', 1.35));
    const key = new THREE.DirectionalLight('#ffe7c4', 3.1);
    key.position.set(-10, 16, 8); key.castShadow = true; key.shadow.mapSize.set(innerWidth < 700 ? 512 : 1024, innerWidth < 700 ? 512 : 1024); key.shadow.bias = -.00025;
    this.scene.add(key);
    const rim = new THREE.DirectionalLight('#b9d7da', .85); rim.position.set(12, 7, -10); this.scene.add(rim);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 55), new THREE.MeshStandardMaterial({ color: '#eee8dc', roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -.09; ground.receiveShadow = true;
    ground.userData.persistent = true;
    this.scene.add(ground);
  }

  setActive(active) {
    this.requestedActive = active;
    this.active = active && !document.hidden;
    if (this.active) { this.resize(); this.invalidate(); }
  }

  setInteractive(interactive) {
    this.interactive = interactive;
    if (!interactive) this.cancelMove();
  }

  update(map, selectedId = null) {
    this.map = map;
    const signature = JSON.stringify({ hexagons: map.hexagons.map(({ id, q, r, clusterId }) => ({ id, q, r, clusterId })), clusters: map.clusters, relations: map.relations });
    if (signature !== this.mapSignature) {
      this.mapSignature = signature;
      this.rebuild();
    }
    if (selectedId !== this.selectedId) {
      this.selectedId = selectedId;
      this.paintSelection();
    }
    this.invalidate();
  }

  rebuild() {
    for (const object of [...this.scene.children]) {
      if (object.userData.persistent || object.isLight) continue;
      this.scene.remove(object); object.geometry?.dispose();
      if (Array.isArray(object.material)) object.material.forEach((m) => m.dispose()); else object.material?.dispose();
    }
    this.tileMeshes = [];
    this.labels.replaceChildren();
    const clusterMap = new Map(this.map.clusters.map((cluster) => [cluster.id, cluster]));
    this.addMembranes(clusterMap);
    this.addRelations(clusterMap);
    const baseGeometry = layerGeometry(SIZE * .925, HEIGHT, .13, .045);
    const capGeometry = layerGeometry(SIZE * .875, CAP_HEIGHT, .15, .03);
    const shadowGeometry = new THREE.PlaneGeometry(SIZE * 2.45, SIZE * 2.05); shadowGeometry.rotateX(-Math.PI / 2);
    const shadows = new THREE.InstancedMesh(shadowGeometry, new THREE.MeshBasicMaterial({ map: this.contactShadowMap, transparent: true, opacity: .52, depthWrite: false, blending: THREE.MultiplyBlending, premultipliedAlpha: true }), this.map.hexagons.length);
    const shadowHelper = new THREE.Object3D();
    this.map.hexagons.forEach((cell, index) => { shadowHelper.position.copy(axial(cell.q, cell.r, -.045)); shadowHelper.scale.set(1, 1, 1); shadowHelper.updateMatrix(); shadows.setMatrixAt(index, shadowHelper.matrix); });
    shadows.renderOrder = 1; this.scene.add(shadows);
    const baseFace = new THREE.MeshStandardMaterial({ color: '#d5d1c8', roughness: .88, metalness: 0, normalMap: this.normalMap, normalScale: new THREE.Vector2(.1, .1) });
    const baseSide = new THREE.MeshStandardMaterial({ color: '#c5c0b6', roughness: .94, metalness: 0, normalMap: this.normalMap, normalScale: new THREE.Vector2(.08, .08) });
    const capFace = new THREE.MeshPhysicalMaterial({ color: '#ffffff', map: this.fiberMap, roughness: .69, metalness: 0, clearcoat: .1, clearcoatRoughness: .72, normalMap: this.normalMap, normalScale: new THREE.Vector2(.42, .42) });
    const capSide = new THREE.MeshStandardMaterial({ color: '#ddd7cc', roughness: .86, metalness: 0, normalMap: this.normalMap, normalScale: new THREE.Vector2(.13, .13) });
    const base = new THREE.InstancedMesh(baseGeometry, [baseFace, baseSide], this.map.hexagons.length);
    const mesh = new THREE.InstancedMesh(capGeometry, [capFace, capSide], this.map.hexagons.length);
    const baseColors = [];
    const capColors = [];
    base.castShadow = true; base.receiveShadow = true; base.renderOrder = 2; base.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.userData.cells = this.map.hexagons; mesh.renderOrder = 3; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.userData.partner = base; mesh.userData.partnerOffsetY = -(HEIGHT / 2 + CAP_HEIGHT / 2 + .012);
    const helper = new THREE.Object3D();
    this.map.hexagons.forEach((cell, index) => {
      const clusterColor = clusterMap.get(cell.clusterId)?.color || '#8d8075';
      const tonalVariation = ((index * 17) % 7 - 3) * .006;
      const capColor = new THREE.Color(clusterColor).offsetHSL(0, -.12, .18 + tonalVariation);
      const baseColor = capColor.clone().offsetHSL(0, .005, -.055);
      baseColors.push(baseColor); capColors.push(capColor);
      helper.position.copy(basePosition(cell)); helper.updateMatrix(); base.setMatrixAt(index, helper.matrix); base.setColorAt(index, baseColor);
      helper.position.copy(capPosition(cell)); helper.updateMatrix(); mesh.setMatrixAt(index, helper.matrix); mesh.setColorAt(index, capColor);
    });
    base.instanceColor.needsUpdate = true; mesh.instanceColor.needsUpdate = true;
    mesh.userData.baseColors = capColors; base.userData.baseColors = baseColors;
    this.scene.add(base, mesh); this.tileMeshes.push(mesh);
    this.addTileInlays(clusterMap);
    this.createLabels(clusterMap);
    this.createSelectionRing();
    this.createMoveIndicators();
    this.paintSelection();
    this.centerCameraOnMap();
    this.fitCameraToMap();
  }

  addMembranes(clusterMap) {
    const fills = []; const linePositions = []; const lineColors = [];
    for (const [id, cluster] of clusterMap) {
      const points = smoothClosed(expanded(hull(this.map.hexagons.filter((h) => h.clusterId === id).map((h) => { const p = axial(h.q, h.r, 0); return { x: p.x, y: p.z }; })), 1.64), 2);
      if (points.length < 3) continue;
      const shape = new THREE.Shape(); shape.moveTo(points[0].x, -points[0].y); points.slice(1).forEach((p) => shape.lineTo(p.x, -p.y)); shape.closePath();
      const fill = new THREE.ShapeGeometry(shape); fill.rotateX(-Math.PI / 2); fill.translate(0, -.02, 0); fills.push(withColor(fill, cluster.color));
      const center = points.reduce((sum, p) => ({ x: sum.x + p.x / points.length, y: sum.y + p.y / points.length }), { x: 0, y: 0 });
      [.98, .9, .82].forEach((scale, band) => {
        const ring = points.map((p) => new THREE.Vector3(center.x + (p.x - center.x) * scale, .008 + band * .006, center.y + (p.y - center.y) * scale));
        ring.forEach((point, i) => { const next = ring[(i + 1) % ring.length]; linePositions.push(point.x, point.y, point.z, next.x, next.y, next.z); const c = new THREE.Color(cluster.color); lineColors.push(c.r,c.g,c.b,c.r,c.g,c.b); });
      });
    }
    if (fills.length) this.scene.add(new THREE.Mesh(mergeGeometries(fills, false), new THREE.MeshBasicMaterial({ vertexColors: true, map: this.fiberMap, transparent: true, opacity: .16, depthWrite: false, side: THREE.DoubleSide })));
    if (linePositions.length) {
      const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3)); geometry.setAttribute('color', new THREE.Float32BufferAttribute(lineColors, 3));
      this.scene.add(new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: .34 })));
    }
  }

  addTileInlays(clusterMap) {
    const positions = []; const colors = [];
    const addRing = (cell, radius, color, yOffset) => {
      const center = capPosition(cell); const rgb = new THREE.Color(color);
      for (let i = 0; i < 6; i += 1) {
        const a = Math.PI / 6 + i * Math.PI / 3; const b = Math.PI / 6 + (i + 1) * Math.PI / 3;
        positions.push(center.x + Math.cos(a) * radius, center.y + CAP_HEIGHT / 2 + yOffset, center.z + Math.sin(a) * radius, center.x + Math.cos(b) * radius, center.y + CAP_HEIGHT / 2 + yOffset, center.z + Math.sin(b) * radius);
        colors.push(rgb.r, rgb.g, rgb.b, rgb.r, rgb.g, rgb.b);
      }
    };
    this.map.hexagons.forEach((cell) => {
      const source = clusterMap.get(cell.clusterId)?.color || '#8d8075';
      addRing(cell, SIZE * .79, new THREE.Color(source).offsetHSL(0, -.08, -.18), .005);
      addRing(cell, SIZE * .745, new THREE.Color(source).offsetHSL(0, -.2, .34), .006);
    });
    const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const inlays = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: .48 }));
    inlays.renderOrder = 4; this.scene.add(inlays);
  }

  center(clusterId) {
    const points = this.map.hexagons.filter((h) => h.clusterId === clusterId).map((h) => axial(h.q, h.r, .05));
    return points.reduce((sum, p) => sum.add(p), new THREE.Vector3()).multiplyScalar(1 / Math.max(1, points.length));
  }

  addRelations(clusterMap) {
    const tubes = []; const casings = []; const arrows = [];
    for (const relation of this.map.relations) {
      if (!clusterMap.has(relation.source) || !clusterMap.has(relation.target)) continue;
      const start = this.center(relation.source); const end = this.center(relation.target); const middle = start.clone().lerp(end, .5); middle.y = .24;
      const curve = new THREE.QuadraticBezierCurve3(start, middle, end);
      const color = clusterMap.get(relation.source).color;
      casings.push(new THREE.TubeGeometry(curve, 24, .046, 5, false));
      tubes.push(withColor(new THREE.TubeGeometry(curve, 24, .026, 5, false), color));
      const arrow = new THREE.ConeGeometry(.095, .28, 10); const position = curve.getPoint(.93); const quaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), curve.getTangent(.93).normalize()); arrow.applyMatrix4(new THREE.Matrix4().compose(position, quaternion, new THREE.Vector3(1,1,1))); arrows.push(withColor(arrow, color));
    }
    if (casings.length) this.scene.add(new THREE.Mesh(mergeGeometries(casings, false), new THREE.MeshStandardMaterial({ color: '#f7f1e6', roughness: .88, transparent: true, opacity: .72 })));
    if (tubes.length) this.scene.add(new THREE.Mesh(mergeGeometries(tubes, false), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .62, transparent: true, opacity: .84 })));
    if (arrows.length) this.scene.add(new THREE.Mesh(mergeGeometries(arrows, false), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .48 })));
  }

  createLabels(clusterMap) {
    for (const [id, cluster] of clusterMap) {
      const label = document.createElement('div'); label.className = 'three-cluster-label'; label.dataset.cluster = id; label.setAttribute('aria-hidden', 'true');
      label.innerHTML = `<strong>${cluster.title}</strong><span>${this.map.hexagons.filter((h) => h.clusterId === id).length} hexágonos</span>`;
      this.labels.append(label);
    }
    this.map.hexagons.forEach((cell, index) => {
      const label = document.createElement('button'); label.type = 'button'; label.className = 'three-cell-label'; label.dataset.cell = cell.id; label.dataset.priority = String(index % 2 === 0); label.textContent = cell.title; label.setAttribute('aria-label', `Selecionar hexágono ${cell.title}`); label.setAttribute('aria-pressed', 'false'); label.addEventListener('click', () => this.onSelect?.(cell.id)); label.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); this.onSelect?.(cell.id); } }); this.labels.append(label);
    });
  }

  createSelectionRing() {
    const makeRing = (radius, color, opacity) => {
      const points = Array.from({ length: 7 }, (_, i) => { const angle = Math.PI / 6 + i * Math.PI / 3; return new THREE.Vector3(Math.cos(angle) * radius, HEIGHT + CAP_HEIGHT + .055, Math.sin(angle) * radius); });
      return new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest: false }));
    };
    this.selectionRings = [makeRing(SIZE * .84, '#f8f5ed', .98), makeRing(SIZE * .9, '#2f86bd', .92)];
    this.selectionRings.forEach((ring) => { ring.visible = false; ring.renderOrder = 12; this.scene.add(ring); });
  }

  createMoveIndicators() {
    const points = Array.from({ length: 7 }, (_, i) => { const angle = Math.PI / 6 + i * Math.PI / 3; return new THREE.Vector3(Math.cos(angle) * SIZE * .93, .245, Math.sin(angle) * SIZE * .93); });
    const originMaterial = new THREE.LineDashedMaterial({ color: '#f8f4e9', dashSize: .12, gapSize: .08, transparent: true, opacity: .95, depthTest: false });
    this.originIndicator = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), originMaterial); this.originIndicator.computeLineDistances();
    this.destinationIndicator = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color: '#3c9b6b', transparent: true, opacity: .98, depthTest: false }));
    for (const indicator of [this.originIndicator, this.destinationIndicator]) { indicator.visible = false; indicator.renderOrder = 15; this.scene.add(indicator); }
  }

  paintSelection() {
    for (const mesh of this.tileMeshes) {
      mesh.userData.cells.forEach((cell, index) => {
        const color = mesh.userData.baseColors[index].clone();
        if (cell.id === this.selectedId) color.lerp(new THREE.Color('#b9e9ff'), .42).offsetHSL(0, .03, .07);
        mesh.setColorAt(index, color);
      });
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    for (const label of this.labels?.querySelectorAll('.three-cell-label') || []) label.setAttribute('aria-pressed', String(label.dataset.cell === this.selectedId));
    const selected = this.map?.hexagons.find((cell) => cell.id === this.selectedId);
    for (const ring of this.selectionRings || []) {
      ring.visible = Boolean(selected);
      if (selected) ring.position.copy(axial(selected.q, selected.r, 0));
    }
  }

  hitAt(event) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    return this.raycaster.intersectObjects(this.tileMeshes, false)[0];
  }

  setInstancePosition(mesh, index, position, scale = 1) {
    const helper = new THREE.Object3D(); helper.position.copy(position); helper.scale.setScalar(scale); helper.updateMatrix();
    mesh.setMatrixAt(index, helper.matrix); mesh.instanceMatrix.needsUpdate = true;
    if (mesh.userData.partner) {
      helper.position.copy(position); helper.position.y += mesh.userData.partnerOffsetY || 0; helper.scale.setScalar(scale); helper.updateMatrix();
      mesh.userData.partner.setMatrixAt(index, helper.matrix); mesh.userData.partner.instanceMatrix.needsUpdate = true;
    }
  }

  pointerDown(event) {
    if (!this.active || !this.interactive || event.button !== 0 || !this.confirmBar?.hidden) return;
    this.canvas.dataset.lastPointer = `${Math.round(event.clientX)},${Math.round(event.clientY)}`;
    const hit = this.hitAt(event); const cell = hit?.object?.userData?.cells?.[hit.instanceId];
    this.canvas.dataset.lastPointerHit = cell?.id || 'none';
    if (!cell) return;
    event.preventDefault(); event.stopPropagation();
    this.controls.enabled = false; this.canvas.setPointerCapture(event.pointerId); this.canvas.classList.add('dragging');
    const origin = capPosition(cell);
    this.drag = { pointerId: event.pointerId, mesh: hit.object, index: hit.instanceId, cell, origin, position: origin.clone(), candidate: { q: cell.q, r: cell.r }, valid: false, moved: false };
    this.selectedId = cell.id; this.originIndicator.position.copy(origin.clone().setY(0)); this.originIndicator.visible = true;
    this.setInstancePosition(hit.object, hit.instanceId, origin.clone().setY(.83), 1.035); this.paintSelection(); this.invalidate();
  }

  pointerMove(event) {
    if (!this.drag || event.pointerId !== this.drag.pointerId) return;
    this.hitAt(event);
    if (!this.raycaster.ray.intersectPlane(this.dragPlane, this.worldPoint)) return;
    const wasMoved = this.drag.moved;
    this.drag.moved ||= Math.hypot(this.worldPoint.x - this.drag.origin.x, this.worldPoint.z - this.drag.origin.z) > .14;
    if (!wasMoved && this.drag.moved) this.onDragStart?.(this.drag.cell.id);
    this.drag.position.set(this.worldPoint.x, .83, this.worldPoint.z);
    this.setInstancePosition(this.drag.mesh, this.drag.index, this.drag.position, 1.035);
    const candidate = worldAxial(this.worldPoint.x, this.worldPoint.z);
    const occupied = this.map.hexagons.some((cell) => cell.id !== this.drag.cell.id && cell.q === candidate.q && cell.r === candidate.r);
    this.drag.candidate = candidate; this.drag.valid = !occupied && (candidate.q !== this.drag.cell.q || candidate.r !== this.drag.cell.r);
    this.destinationIndicator.position.copy(axial(candidate.q, candidate.r, 0)); this.destinationIndicator.material.color.set(this.drag.valid ? '#379b6c' : '#bd554e'); this.destinationIndicator.visible = true;
    this.invalidate();
  }

  pointerUp(event) {
    if (!this.drag || event.pointerId !== this.drag.pointerId) return;
    if (this.canvas.hasPointerCapture(event.pointerId)) this.canvas.releasePointerCapture(event.pointerId);
    this.controls.enabled = true; this.canvas.classList.remove('dragging'); this.suppressClick = true; setTimeout(() => { this.suppressClick = false; }, 0);
    if (!this.drag.moved) { const selectedId = this.drag.cell.id; this.canvas.dataset.lastInteraction = `select:${selectedId}`; this.cancelMove(); this.onSelect?.(selectedId); return; }
    if (!this.drag.valid) { this.canvas.dataset.lastInteraction = `cancel:${this.drag.cell.id}`; this.cancelMove(); return; }
    this.confirmBar.querySelector('#threeMoveCopy').textContent = `${this.drag.cell.title}: (${this.drag.cell.q}, ${this.drag.cell.r}) → (${this.drag.candidate.q}, ${this.drag.candidate.r})`;
    this.confirmBar.hidden = false; this.confirmBar.querySelector('[data-three-confirm]').focus(); this.invalidate();
    this.canvas.dataset.lastInteraction = `preview:${this.drag.cell.id}`;
  }

  confirmMove() {
    if (!this.drag?.valid) return;
    const pending = this.drag; this.drag = null; this.confirmBar.hidden = true; this.originIndicator.visible = false; this.destinationIndicator.visible = false;
    const accepted = this.onMove?.(pending.cell.id, pending.candidate.q, pending.candidate.r);
    this.canvas.dataset.lastInteraction = `${accepted ? 'commit' : 'reject'}:${pending.cell.id}`;
    if (!accepted) this.setInstancePosition(pending.mesh, pending.index, pending.origin);
    this.controls.enabled = true; this.canvas.classList.remove('dragging'); this.invalidate();
  }

  cancelMove() {
    if (this.drag) this.setInstancePosition(this.drag.mesh, this.drag.index, this.drag.origin);
    this.drag = null; if (this.confirmBar) this.confirmBar.hidden = true;
    if (this.originIndicator) this.originIndicator.visible = false; if (this.destinationIndicator) this.destinationIndicator.visible = false;
    this.controls.enabled = true; this.canvas.classList.remove('dragging'); this.invalidate();
  }

  pick(event) {
    if (!this.active || this.suppressClick) return;
    const hit = this.hitAt(event);
    const cell = hit?.object?.userData?.cells?.[hit.instanceId];
    if (cell) this.onSelect?.(cell.id);
  }

  resetCamera() {
    const compact = innerWidth < 700;
    this.camera.position.set(compact ? 0 : -1.6, compact ? 23 : 24, compact ? 24 : 18);
    this.camera.zoom = compact ? .46 : innerWidth < 1100 ? .5 : .62;
    this.camera.lookAt(0, 0, 0); this.camera.updateProjectionMatrix();
  }

  resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const height = 17; const aspect = rect.width / rect.height;
    this.camera.left = -height * aspect / 2; this.camera.right = height * aspect / 2; this.camera.top = height / 2; this.camera.bottom = -height / 2;
    this.camera.updateProjectionMatrix(); this.renderer.setSize(rect.width, rect.height, false); if (this.map) this.fitCameraToMap(); this.invalidate();
  }

  centerCameraOnMap() {
    if (!this.map?.hexagons?.length) return;
    const box = new THREE.Box3(); this.map.hexagons.forEach((cell) => box.expandByPoint(axial(cell.q, cell.r, 0)));
    const center = box.getCenter(new THREE.Vector3()); center.y = 0;
    if (innerWidth >= 700) center.z -= 2;
    const offset = this.camera.position.clone().sub(this.controls.target);
    this.controls.target.copy(center); this.camera.position.copy(center).add(offset); this.camera.lookAt(center); this.controls.update();
  }

  fitCameraToMap() {
    if (!this.map?.hexagons?.length) return;
    if (innerWidth < 700) {
      this.camera.zoom = .46;
      this.camera.updateProjectionMatrix();
      return;
    }
    this.camera.updateMatrixWorld(); this.camera.updateProjectionMatrix();
    let maxX = .01; let maxY = .01;
    for (const cell of this.map.hexagons) {
      const projected = axial(cell.q, cell.r, .2).project(this.camera);
      maxX = Math.max(maxX, Math.abs(projected.x)); maxY = Math.max(maxY, Math.abs(projected.y));
    }
    const factor = Math.min((innerWidth < 700 ? .62 : .88) / maxX, .76 / maxY);
    if (Number.isFinite(factor) && Math.abs(factor - 1) > .01) {
      this.camera.zoom = THREE.MathUtils.clamp(this.camera.zoom * factor, .2, .9);
      this.camera.updateProjectionMatrix();
    }
  }

  updateLabels() {
    for (const label of this.labels.children) {
      const isCluster = Boolean(label.dataset.cluster);
      const cell = !isCluster ? this.map.hexagons.find((item) => item.id === label.dataset.cell) : null;
      const dragging = !isCluster && this.drag?.cell.id === cell.id;
      const p = isCluster ? this.center(label.dataset.cluster) : dragging ? this.drag.position.clone() : capPosition(cell).add(new THREE.Vector3(0, .055, 0));
      if (isCluster) p.y = .6;
      p.project(this.camera);
      let left = (p.x * .5 + .5) * this.canvas.clientWidth; let top = (-p.y * .5 + .5) * this.canvas.clientHeight + (isCluster ? -68 : 0);
      const mobileClusterVisible = !isCluster || innerWidth >= 700 || (Math.abs(p.x) < 1.04 && Math.abs(p.y) < 1.04);
      if (isCluster && innerWidth < 700) { const halfWidth = Math.max(72, label.offsetWidth / 2 + 8); left = THREE.MathUtils.clamp(left, halfWidth, this.canvas.clientWidth - halfWidth); top = THREE.MathUtils.clamp(top, 222, this.canvas.clientHeight - 120); }
      label.style.left = `${left}px`; label.style.top = `${top}px`;
      if (isCluster) label.style.opacity = mobileClusterVisible ? '1' : '0';
      if (!isCluster) {
        const readableZoom = innerWidth < 700 ? .42 : innerWidth < 900 ? .44 : .6;
        const hiddenByDensity = this.camera.zoom < readableZoom;
        label.style.opacity = hiddenByDensity && cell.id !== this.selectedId ? '0' : '1';
      }
    }
    if (innerWidth < 700) this.resolveMobileLabelCollisions();
  }

  resolveMobileLabelCollisions() {
    const labels = [...this.labels.querySelectorAll('.three-cluster-label')].filter((label) => label.style.opacity !== '0').sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
    const placed = [];
    for (const label of labels) {
      let attempts = 0; let rect = label.getBoundingClientRect();
      while (attempts < 6) {
        const collision = placed.find((other) => rect.left < other.right + 6 && rect.right > other.left - 6 && rect.top < other.bottom + 4 && rect.bottom > other.top - 4);
        if (!collision) break;
        const nextTop = Math.min(this.canvas.clientHeight - 112, Number.parseFloat(label.style.top) + collision.bottom - rect.top + 8);
        label.style.top = `${nextTop}px`; rect = label.getBoundingClientRect(); attempts += 1;
      }
      placed.push(rect);
    }
  }

  invalidate() {
    if (this.disposed || !this.active || this.frame) return;
    const queuedAt = performance.now();
    this.frame = requestAnimationFrame(() => {
      const startedAt = performance.now(); this.frame = 0; this.controls.update(); this.canvas.dataset.cameraZoom = this.camera.zoom.toFixed(3); this.updateLabels(); this.renderer.render(this.scene, this.camera);
      this.frameLatencies.push(startedAt - queuedAt); this.renderDurations.push(performance.now() - startedAt);
      if (this.renderDurations.length > 120) { this.renderDurations.shift(); this.frameLatencies.shift(); }
      const percentile = (values, p) => { const sorted = [...values].sort((a, b) => a - b); return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))] || 0; };
      this.canvas.dataset.renderMsMedian = percentile(this.renderDurations, .5).toFixed(2); this.canvas.dataset.renderMsP95 = percentile(this.renderDurations, .95).toFixed(2); this.canvas.dataset.rafLatencyP95 = percentile(this.frameLatencies, .95).toFixed(2); this.canvas.dataset.renderSamples = String(this.renderDurations.length);
      this.canvas.dataset.renderCalls = String(this.renderer.info.render.calls); this.canvas.dataset.triangles = String(this.renderer.info.render.triangles); this.canvas.dataset.textures = String(this.renderer.info.memory.textures); this.canvas.dataset.dpr = this.renderer.getPixelRatio().toFixed(2);
    });
  }

  forceContextLossForQA() {
    this.renderer.forceContextLoss();
  }

  dispose() {
    this.disposed = true; cancelAnimationFrame(this.frame); this.resizeObserver.disconnect(); this.controls.removeEventListener('change', this.handleControlsChange); this.controls.dispose();
    for (const type of ['click', 'pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'webglcontextlost', 'webglcontextrestored']) this.canvas.removeEventListener(type, this.handlers[type.replace('webgl', '')]);
    this.cancelButton?.removeEventListener('click', this.handlers.cancel); this.confirmButton?.removeEventListener('click', this.handlers.confirm);
    document.removeEventListener('visibilitychange', this.handlers.visibilitychange);
    this.scene.traverse((object) => { object.geometry?.dispose(); if (Array.isArray(object.material)) object.material.forEach((material) => material.dispose()); else object.material?.dispose(); });
    this.labels.replaceChildren(); this.renderer.dispose(); this.renderer.forceContextLoss();
    for (const texture of [this.normalMap, this.fiberMap, this.contactShadowMap]) texture?.dispose();
  }
}
