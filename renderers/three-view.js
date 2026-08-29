import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';

const SQRT3 = Math.sqrt(3);
const SIZE = 1.04;
const HEIGHT = .3;

function heroGeometry() {
  const shape = new THREE.Shape();
  for (let i = 0; i < 6; i += 1) {
    const angle = Math.PI / 6 + i * Math.PI / 3;
    const x = Math.cos(angle) * SIZE * .97;
    const y = Math.sin(angle) * SIZE * .97;
    if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
  }
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: HEIGHT, steps: 1, bevelEnabled: true, bevelSegments: 3, bevelSize: .065, bevelThickness: .055, curveSegments: 2 });
  geometry.translate(0, 0, -HEIGHT / 2);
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
    context.fillStyle = `rgba(${value},${value},${value},${.025 + random() * .06})`;
    const x = random() * 256; const y = random() * 256; const length = 1 + random() * 8;
    context.fillRect(x, y, length, random() < .86 ? .45 : 1);
  }
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.repeat.set(1.15, 1.15); return texture;
}

function axial(q, r, y = HEIGHT / 2) {
  return new THREE.Vector3(SIZE * SQRT3 * (q + r / 2), y, SIZE * 1.5 * r);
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

export class HexMapThreeView {
  constructor({ canvas, labels, onSelect }) {
    this.canvas = canvas;
    this.labels = labels;
    this.onSelect = onSelect;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#eee8dc');
    this.scene.fog = new THREE.FogExp2('#eee8dc', .006);
    this.camera = new THREE.OrthographicCamera(-14, 14, 9, -9, .1, 100);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = .92;
    this.controls = new MapControls(this.camera, canvas);
    this.controls.enableRotate = false;
    this.controls.enableDamping = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.controls.dampingFactor = .08;
    this.controls.minZoom = .45;
    this.controls.maxZoom = 2.5;
    this.controls.addEventListener('change', () => this.invalidate());
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.tileMeshes = [];
    this.frame = 0;
    this.active = false;
    this.mapSignature = '';
    this.selectedId = null;
    this.resetCamera();
    const loader = new THREE.TextureLoader();
    this.normalMap = loader.load('./assets/materials/book-pattern/book_pattern_nor_gl_1k.jpg', () => this.invalidate());
    this.armMap = loader.load('./assets/materials/book-pattern/book_pattern_arm_1k.jpg', () => this.invalidate());
    this.fiberMap = fiberAlbedoTexture();
    for (const texture of [this.normalMap, this.armMap]) {
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.repeat.set(1.65, 1.65); texture.colorSpace = THREE.NoColorSpace;
      texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    }
    this.addEnvironment();
    canvas.addEventListener('click', (event) => this.pick(event));
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas.parentElement);
  }

  addEnvironment() {
    this.scene.add(new THREE.AmbientLight('#fff7ea', .24));
    this.scene.add(new THREE.HemisphereLight('#fffaf0', '#736c60', 1.35));
    const key = new THREE.DirectionalLight('#ffe7c4', 3.1);
    key.position.set(-10, 16, 8); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -.00025;
    this.scene.add(key);
    const rim = new THREE.DirectionalLight('#b9d7da', .85); rim.position.set(12, 7, -10); this.scene.add(rim);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 55), new THREE.MeshStandardMaterial({ color: '#eee8dc', roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -.09; ground.receiveShadow = true;
    ground.userData.persistent = true;
    this.scene.add(ground);
  }

  setActive(active) {
    this.active = active;
    if (active) { this.resize(); this.invalidate(); }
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
    const geometry = heroGeometry();
    const shadowGeometry = new THREE.PlaneGeometry(SIZE * 2.45, SIZE * 2.05); shadowGeometry.rotateX(-Math.PI / 2);
    const shadows = new THREE.InstancedMesh(shadowGeometry, new THREE.MeshBasicMaterial({ map: contactShadowTexture(), transparent: true, opacity: .72, depthWrite: false, blending: THREE.MultiplyBlending }), this.map.hexagons.length);
    const shadowHelper = new THREE.Object3D();
    this.map.hexagons.forEach((cell, index) => { shadowHelper.position.copy(axial(cell.q, cell.r, -.045)); shadowHelper.scale.set(1, 1, 1); shadowHelper.updateMatrix(); shadows.setMatrixAt(index, shadowHelper.matrix); });
    shadows.renderOrder = 1; this.scene.add(shadows);
    for (const cluster of [...this.map.clusters, { id: null, color: '#8d8075' }]) {
      const cells = this.map.hexagons.filter((hex) => (hex.clusterId || null) === cluster.id);
      if (!cells.length) continue;
      const faceColor = new THREE.Color(cluster.color).offsetHSL(0, -.12, .18);
      const face = new THREE.MeshPhysicalMaterial({ color: faceColor, map: this.fiberMap, roughness: .74, metalness: 0, clearcoat: .07, clearcoatRoughness: .74, normalMap: this.normalMap, normalScale: new THREE.Vector2(.28, .28), roughnessMap: this.armMap });
      const side = new THREE.MeshStandardMaterial({ color: faceColor.clone().offsetHSL(0, .02, -.11), roughness: .9, metalness: 0, normalMap: this.normalMap, normalScale: new THREE.Vector2(.09, .09) });
      const mesh = new THREE.InstancedMesh(geometry, [face, side], cells.length);
      mesh.castShadow = true; mesh.receiveShadow = true; mesh.userData.cells = cells; mesh.renderOrder = 2;
      const helper = new THREE.Object3D();
      cells.forEach((cell, index) => { helper.position.copy(axial(cell.q, cell.r)); helper.updateMatrix(); mesh.setMatrixAt(index, helper.matrix); });
      this.scene.add(mesh); this.tileMeshes.push(mesh);
    }
    this.createLabels(clusterMap);
    this.createSelectionRing();
    this.paintSelection();
  }

  addMembranes(clusterMap) {
    for (const [id, cluster] of clusterMap) {
      const points = expanded(hull(this.map.hexagons.filter((h) => h.clusterId === id).map((h) => { const p = axial(h.q, h.r, 0); return { x: p.x, y: p.z }; })));
      if (points.length < 3) continue;
      const shape = new THREE.Shape(); shape.moveTo(points[0].x, -points[0].y); points.slice(1).forEach((p) => shape.lineTo(p.x, -p.y)); shape.closePath();
      const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ color: cluster.color, transparent: true, opacity: .13, depthWrite: false, side: THREE.DoubleSide }));
      mesh.rotation.x = -Math.PI / 2; mesh.position.y = -.02; this.scene.add(mesh);
      const center = points.reduce((sum, p) => ({ x: sum.x + p.x / points.length, y: sum.y + p.y / points.length }), { x: 0, y: 0 });
      [.98, .9, .82].forEach((scale, band) => {
        const ring = points.map((p) => new THREE.Vector3(center.x + (p.x - center.x) * scale, .008 + band * .006, center.y + (p.y - center.y) * scale));
        ring.push(ring[0]);
        this.scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(ring), new THREE.LineBasicMaterial({ color: cluster.color, transparent: true, opacity: .24 - band * .045 })));
      });
    }
  }

  center(clusterId) {
    const points = this.map.hexagons.filter((h) => h.clusterId === clusterId).map((h) => axial(h.q, h.r, .05));
    return points.reduce((sum, p) => sum.add(p), new THREE.Vector3()).multiplyScalar(1 / Math.max(1, points.length));
  }

  addRelations(clusterMap) {
    for (const relation of this.map.relations) {
      if (!clusterMap.has(relation.source) || !clusterMap.has(relation.target)) continue;
      const start = this.center(relation.source); const end = this.center(relation.target); const middle = start.clone().lerp(end, .5); middle.y = .24;
      const curve = new THREE.QuadraticBezierCurve3(start, middle, end);
      const color = clusterMap.get(relation.source).color;
      this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 32, .025, 6, false), new THREE.MeshStandardMaterial({ color, roughness: .55, transparent: true, opacity: .75 })));
      const arrow = new THREE.Mesh(new THREE.ConeGeometry(.095, .28, 10), new THREE.MeshStandardMaterial({ color, roughness: .48 }));
      arrow.position.copy(curve.getPoint(.93)); arrow.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), curve.getTangent(.93).normalize()); this.scene.add(arrow);
    }
  }

  createLabels(clusterMap) {
    for (const [id, cluster] of clusterMap) {
      const label = document.createElement('div'); label.className = 'three-cluster-label'; label.dataset.cluster = id;
      label.innerHTML = `<strong>${cluster.title}</strong><span>${this.map.hexagons.filter((h) => h.clusterId === id).length} hexágonos</span>`;
      this.labels.append(label);
    }
    this.map.hexagons.forEach((cell, index) => {
      const label = document.createElement('div'); label.className = 'three-cell-label'; label.dataset.cell = cell.id; label.dataset.priority = String(index % 2 === 0); label.textContent = cell.title; this.labels.append(label);
    });
  }

  createSelectionRing() {
    const makeRing = (radius, color, opacity) => {
      const points = Array.from({ length: 7 }, (_, i) => { const angle = Math.PI / 6 + i * Math.PI / 3; return new THREE.Vector3(Math.cos(angle) * radius, .235, Math.sin(angle) * radius); });
      return new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest: false }));
    };
    this.selectionRings = [makeRing(SIZE * .84, '#f8f5ed', .98), makeRing(SIZE * .9, '#2f86bd', .92)];
    this.selectionRings.forEach((ring) => { ring.visible = false; ring.renderOrder = 12; this.scene.add(ring); });
  }

  paintSelection() {
    for (const mesh of this.tileMeshes) {
      mesh.userData.cells.forEach((cell, index) => mesh.setColorAt(index, new THREE.Color(cell.id === this.selectedId ? '#b9e9ff' : '#ffffff')));
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    const selected = this.map?.hexagons.find((cell) => cell.id === this.selectedId);
    for (const ring of this.selectionRings || []) {
      ring.visible = Boolean(selected);
      if (selected) ring.position.copy(axial(selected.q, selected.r, 0));
    }
  }

  pick(event) {
    if (!this.active) return;
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hit = this.raycaster.intersectObjects(this.tileMeshes, false)[0];
    const cell = hit?.object?.userData?.cells?.[hit.instanceId];
    if (cell) this.onSelect?.(cell.id);
  }

  resetCamera() {
    this.camera.position.set(0, 19, 21); this.camera.zoom = .62; this.camera.lookAt(0, 0, 0); this.camera.updateProjectionMatrix();
  }

  resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const height = 17; const aspect = rect.width / rect.height;
    this.camera.left = -height * aspect / 2; this.camera.right = height * aspect / 2; this.camera.top = height / 2; this.camera.bottom = -height / 2;
    this.camera.updateProjectionMatrix(); this.renderer.setSize(rect.width, rect.height, false); this.invalidate();
  }

  updateLabels() {
    for (const label of this.labels.children) {
      const isCluster = Boolean(label.dataset.cluster);
      const cell = !isCluster ? this.map.hexagons.find((item) => item.id === label.dataset.cell) : null;
      const p = isCluster ? this.center(label.dataset.cluster) : axial(cell.q, cell.r, .26);
      if (isCluster) p.y = .6;
      p.project(this.camera);
      label.style.left = `${(p.x * .5 + .5) * this.canvas.clientWidth}px`; label.style.top = `${(-p.y * .5 + .5) * this.canvas.clientHeight + (isCluster ? -55 : 0)}px`;
      if (!isCluster) {
        const hiddenByDensity = this.camera.zoom < .54 || (this.camera.zoom < .7 && label.dataset.priority !== 'true');
        label.style.opacity = hiddenByDensity && cell.id !== this.selectedId ? '0' : '1';
      }
    }
  }

  invalidate() {
    if (!this.active || this.frame) return;
    this.frame = requestAnimationFrame(() => { this.frame = 0; this.controls.update(); this.updateLabels(); this.renderer.render(this.scene, this.camera); });
  }

  dispose() {
    cancelAnimationFrame(this.frame); this.resizeObserver.disconnect(); this.controls.dispose(); this.renderer.dispose();
  }
}
