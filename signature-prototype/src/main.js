import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { createInitialMap } from '../../data.js';
import { convexHull, expandedHull, pixelToAxial, coordKey, neighbors } from '../../hex.js';

const map = createInitialMap();
const canvas = document.querySelector('#scene');
const labelsRoot = document.querySelector('#labels');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const SIZE = 1.04;
const TILE_HEIGHT = .3;
const CLUSTER_LIFT = .03;
const clusterById = new Map(map.clusters.map((cluster) => [cluster.id, cluster]));
const occupied = () => new Map(map.hexagons.map((hex) => [coordKey(hex.q, hex.r), hex]));
const indexById = new Map(map.hexagons.map((hex, index) => [hex.id, index]));
const identity = new THREE.Object3D();
const pointer = new THREE.Vector2();
const raycaster = new THREE.Raycaster();
const dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const worldPoint = new THREE.Vector3();
const clockSamples = [];
let renderer, camera, controls, tiles, destination, originGhost;
let selected = null;
let drag = null;
let framePending = false;
let lastFrame = performance.now();

function axialWorld(q, r, y = TILE_HEIGHT / 2) {
  return new THREE.Vector3(SIZE * Math.sqrt(3) * (q + r / 2), y, SIZE * 1.5 * r);
}

function worldAxial(x, z) {
  // axialWorld uses the pointy-top basis, while the product helper uses the
  // equivalent flat-top basis. Swapping axes and coordinates keeps one tested
  // rounding implementation instead of introducing a second cubeRound.
  const swapped = pixelToAxial(z, x, { x: 0, y: 0 }, SIZE);
  return { q: swapped.r, r: swapped.q };
}

function invalidate() {
  if (framePending) return;
  framePending = true;
  requestAnimationFrame(render);
}

function render(now) {
  framePending = false;
  const delta = now - lastFrame;
  lastFrame = now;
  if (delta < 250) {
    clockSamples.push(delta);
    if (clockSamples.length > 120) clockSamples.shift();
  }
  controls?.update();
  updateLabels();
  renderer.render(scene, camera);
  updateDebug();
}

const scene = new THREE.Scene();
scene.background = new THREE.Color('#eee8dc');
scene.fog = new THREE.FogExp2('#eee8dc', .006);

function boot() {
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  } catch (error) {
    showFallback(error);
    return;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  camera = new THREE.OrthographicCamera(-14, 14, 9, -9, .1, 100);
  resetCamera();
  controls = new MapControls(camera, canvas);
  controls.enableDamping = !reduceMotion;
  controls.dampingFactor = .08;
  controls.enableRotate = false;
  controls.screenSpacePanning = false;
  controls.minZoom = .65;
  controls.maxZoom = 2.5;
  controls.mouseButtons.LEFT = THREE.MOUSE.PAN;
  controls.touches.ONE = THREE.TOUCH.PAN;
  controls.touches.TWO = THREE.TOUCH.DOLLY_PAN;
  controls.addEventListener('change', invalidate);

  addLighting();
  addGround();
  createMembranes();
  createRelations();
  createTiles();
  createLabels();
  createAccessibilityGrid();
  bindInteraction();
  selectHex(map.hexagons.find((hex) => hex.id === 'authority') || map.hexagons[0]);
  resize();
  invalidate();
}

function addLighting() {
  scene.add(new THREE.AmbientLight('#fff7ea', .42));
  scene.add(new THREE.HemisphereLight('#fffaf0', '#8b8578', 1.2));
  const key = new THREE.DirectionalLight('#fff1d6', 2.0);
  key.position.set(-9, 15, 10);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = key.shadow.camera.bottom = -22;
  key.shadow.camera.right = key.shadow.camera.top = 22;
  scene.add(key);
  const fill = new THREE.DirectionalLight('#bcd9db', .38);
  fill.position.set(10, 8, -9);
  scene.add(fill);
}

function addGround() {
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 55), new THREE.MeshStandardMaterial({ color: '#eee8dc', roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -.09;
  ground.receiveShadow = true;
  scene.add(ground);
}

function createTileGeometry() {
  const geometry = new THREE.CylinderGeometry(SIZE * .91, SIZE * .91, TILE_HEIGHT, 6, 2, false);
  geometry.rotateY(Math.PI / 6);
  geometry.computeVertexNormals();
  return geometry;
}

function createTiles() {
  const normal = new THREE.TextureLoader().load('./assets/materials/book-pattern/book_pattern_nor_gl_1k.jpg', invalidate);
  normal.wrapS = normal.wrapT = THREE.RepeatWrapping;
  normal.repeat.set(1.2, 1.2);
  normal.colorSpace = THREE.NoColorSpace;
  const material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .82, metalness: 0, normalMap: normal, normalScale: new THREE.Vector2(.12, .12) });
  tiles = new THREE.InstancedMesh(createTileGeometry(), material, map.hexagons.length);
  tiles.name = 'hexagon-instances';
  tiles.castShadow = true;
  tiles.receiveShadow = true;
  tiles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  map.hexagons.forEach((hex, index) => {
    setTileMatrix(index, axialWorld(hex.q, hex.r));
    const color = new THREE.Color(clusterById.get(hex.clusterId).color);
    color.offsetHSL(0, -.14, .23);
    tiles.setColorAt(index, color);
  });
  tiles.instanceColor.needsUpdate = true;
  scene.add(tiles);

  const ghostGeometry = createTileGeometry();
  originGhost = new THREE.LineSegments(new THREE.EdgesGeometry(ghostGeometry), new THREE.LineDashedMaterial({ color: '#f6f1e5', dashSize: .16, gapSize: .1, transparent: true, opacity: .95 }));
  originGhost.computeLineDistances();
  originGhost.visible = false;
  scene.add(originGhost);

  destination = new THREE.Mesh(createTileGeometry(), new THREE.MeshBasicMaterial({ color: '#4b9d67', transparent: true, opacity: .36, depthWrite: false }));
  destination.scale.setScalar(1.05);
  destination.visible = false;
  scene.add(destination);
}

function setTileMatrix(index, position, scale = 1) {
  identity.position.copy(position);
  identity.rotation.set(0, 0, 0);
  identity.scale.setScalar(scale);
  identity.updateMatrix();
  tiles?.setMatrixAt(index, identity.matrix);
  if (tiles) tiles.instanceMatrix.needsUpdate = true;
}

function clusterPoints(clusterId) {
  return map.hexagons.filter((hex) => hex.clusterId === clusterId).map((hex) => {
    const p = axialWorld(hex.q, hex.r, 0);
    return { x: p.x, y: p.z };
  });
}

function createMembranes() {
  map.clusters.forEach((cluster) => {
    let hull = convexHull(clusterPoints(cluster.id));
    hull = expandedHull(hull, 1.15);
    if (hull.length < 3) return;
    const shape = new THREE.Shape();
    shape.moveTo(hull[0].x, -hull[0].y);
    hull.slice(1).forEach((p) => shape.lineTo(p.x, -p.y));
    shape.closePath();
    const membrane = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ color: cluster.color, transparent: true, opacity: .13, depthWrite: false, side: THREE.DoubleSide }));
    membrane.name = `membrane-${cluster.id}`;
    membrane.rotation.x = -Math.PI / 2;
    membrane.position.y = -.02;
    scene.add(membrane);
    [1, .78, .6].forEach((scale, band) => {
      const points = hull.map((p) => new THREE.Vector3(p.x * scale, .02 + band * .008, p.y * scale));
      const center = points.reduce((sum, p) => sum.add(p), new THREE.Vector3()).multiplyScalar(1 / points.length);
      const linePoints = points.map((p) => p.clone().sub(center).add(center)).concat(points[0]);
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(linePoints), new THREE.LineBasicMaterial({ color: cluster.color, transparent: true, opacity: .15 - band * .025 }));
      scene.add(line);
    });
  });
}

function clusterCenter(id) {
  const points = map.hexagons.filter((hex) => hex.clusterId === id).map((hex) => axialWorld(hex.q, hex.r, .05));
  return points.reduce((sum, p) => sum.add(p), new THREE.Vector3()).multiplyScalar(1 / points.length);
}

function createRelations() {
  map.relations.forEach((relation, i) => {
    const start = clusterCenter(relation.source);
    const end = clusterCenter(relation.target);
    const middle = start.clone().lerp(end, .5);
    middle.y = .22 + (i % 2) * .12;
    middle.x += (end.z - start.z) * .08;
    middle.z -= (end.x - start.x) * .08;
    const curve = new THREE.QuadraticBezierCurve3(start, middle, end);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(40)), new THREE.LineBasicMaterial({ color: clusterById.get(relation.source).color, transparent: true, opacity: .58 }));
    scene.add(line);
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(.13, .36, 8), new THREE.MeshBasicMaterial({ color: clusterById.get(relation.source).color }));
    arrow.position.copy(curve.getPoint(.94));
    arrow.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), curve.getTangent(.94).normalize());
    scene.add(arrow);
  });
}

function createLabels() {
  map.clusters.forEach((cluster) => {
    const el = document.createElement('div');
    el.className = 'cluster-label';
    el.dataset.cluster = cluster.id;
    el.innerHTML = `<strong>${cluster.title}</strong><span>${map.hexagons.filter((h) => h.clusterId === cluster.id).length} hexágonos</span>`;
    labelsRoot.append(el);
  });
  map.hexagons.forEach((hex, index) => {
    if (index % 2 && hex.id !== 'authority') return;
    const el = document.createElement('div');
    el.className = 'cell-label';
    el.dataset.hex = hex.id;
    el.textContent = hex.title;
    labelsRoot.append(el);
  });
}

function updateLabels() {
  if (!camera) return;
  labelsRoot.querySelectorAll('[data-cluster]').forEach((el) => {
    const p = clusterCenter(el.dataset.cluster);
    p.y = .55;
    positionLabel(el, p, 0, -78);
  });
  labelsRoot.querySelectorAll('[data-hex]').forEach((el) => {
    const hex = map.hexagons[indexById.get(el.dataset.hex)];
    const p = selected?.id === hex.id && drag ? drag.position.clone() : axialWorld(hex.q, hex.r, .45);
    positionLabel(el, p, 0, 0);
    el.style.opacity = camera.zoom < .8 && selected?.id !== hex.id ? '0' : '1';
  });
}

function positionLabel(el, point, dx, dy) {
  const projected = point.clone().project(camera);
  el.style.left = `${(projected.x * .5 + .5) * innerWidth + dx}px`;
  el.style.top = `${(-projected.y * .5 + .5) * innerHeight + dy}px`;
  el.hidden = projected.z > 1;
}

function createAccessibilityGrid() {
  const root = document.querySelector('#a11y-grid');
  map.hexagons.forEach((hex) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.role = 'option';
    button.textContent = `${hex.title}, cluster ${clusterById.get(hex.clusterId).title}, energia ${hex.fields.energy}`;
    button.addEventListener('focus', () => selectHex(hex));
    root.append(button);
  });
}

function bindInteraction() {
  canvas.addEventListener('pointerdown', pointerDown);
  canvas.addEventListener('pointermove', pointerMove);
  canvas.addEventListener('pointerup', pointerUp);
  canvas.addEventListener('pointercancel', cancelMove);
  addEventListener('resize', resize);
  document.querySelector('#reset-camera').addEventListener('click', () => { resetCamera(); controls.target.set(0, 0, 0); controls.update(); invalidate(); });
  document.querySelector('#toggle-debug').addEventListener('click', (event) => { const debug = document.querySelector('#debug'); debug.hidden = !debug.hidden; event.currentTarget.setAttribute('aria-pressed', String(!debug.hidden)); invalidate(); });
  document.querySelector('#confirm-move').addEventListener('click', confirmMove);
  document.querySelector('#cancel-move').addEventListener('click', cancelMove);
  document.querySelector('#close-inspector').addEventListener('click', () => document.querySelector('#inspector').hidden = true);
  document.querySelector('#help').addEventListener('click', () => alert('Selecione e arraste uma peça. Solte sobre um espaço vazio vizinho. A alteração só acontece depois da confirmação.'));
}

function setPointer(event) {
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
}

function pointerDown(event) {
  if (document.querySelector('#commit-bar').hidden === false) return;
  setPointer(event);
  const hit = raycaster.intersectObject(tiles, false)[0];
  if (!hit || hit.instanceId == null) { canvas.dataset.interaction = 'miss'; return; }
  event.preventDefault();
  controls.enabled = false;
  canvas.setPointerCapture(event.pointerId);
  canvas.classList.add('dragging');
  const hex = map.hexagons[hit.instanceId];
  selectHex(hex);
  const origin = axialWorld(hex.q, hex.r);
  drag = { index: hit.instanceId, pointerId: event.pointerId, origin, position: origin.clone(), candidate: null, valid: false, moved: false };
  canvas.dataset.interaction = `lift:${hex.id}`;
  originGhost.position.copy(origin);
  originGhost.visible = true;
  setTileMatrix(drag.index, origin.clone().setY(.78), 1.04);
  invalidate();
}

function pointerMove(event) {
  if (!drag || event.pointerId !== drag.pointerId) return;
  setPointer(event);
  if (!raycaster.ray.intersectPlane(dragPlane, worldPoint)) return;
  drag.moved ||= worldPoint.distanceTo(drag.origin) > .16;
  drag.position.set(worldPoint.x, .82, worldPoint.z);
  setTileMatrix(drag.index, drag.position, 1.04);
  const candidate = worldAxial(worldPoint.x, worldPoint.z);
  const key = coordKey(candidate.q, candidate.r);
  const cellAtTarget = occupied().get(key);
  const adjacent = neighbors(candidate.q, candidate.r).some(({ q, r }) => occupied().has(coordKey(q, r)));
  drag.candidate = candidate;
  drag.valid = !cellAtTarget && adjacent;
  canvas.dataset.interaction = `${drag.valid ? 'valid' : 'invalid'}:${candidate.q},${candidate.r}`;
  destination.position.copy(axialWorld(candidate.q, candidate.r, .18));
  destination.material.color.set(drag.valid ? '#39966b' : '#b2534d');
  destination.visible = true;
  invalidate();
}

function pointerUp(event) {
  if (!drag || event.pointerId !== drag.pointerId) return;
  canvas.releasePointerCapture(event.pointerId);
  canvas.classList.remove('dragging');
  controls.enabled = true;
  if (!drag.moved || !drag.valid) {
    cancelMove();
    return;
  }
  canvas.dataset.interaction = 'awaiting-confirmation';
  destination.visible = true;
  document.querySelector('#commit-copy').textContent = `${selected.title}: (${selected.q}, ${selected.r}) → (${drag.candidate.q}, ${drag.candidate.r})`;
  document.querySelector('#commit-bar').hidden = false;
  document.querySelector('#confirm-move').focus();
  invalidate();
}

function confirmMove() {
  if (!drag?.valid) return;
  selected.q = drag.candidate.q;
  selected.r = drag.candidate.r;
  canvas.dataset.interaction = `committed:${selected.id}`;
  setTileMatrix(drag.index, axialWorld(selected.q, selected.r));
  finishMove();
}

function cancelMove() {
  canvas.dataset.interaction = `cancelled:${canvas.dataset.interaction || 'idle'}`;
  if (drag) setTileMatrix(drag.index, drag.origin);
  finishMove();
}

function finishMove() {
  drag = null;
  destination && (destination.visible = false);
  originGhost && (originGhost.visible = false);
  document.querySelector('#commit-bar').hidden = true;
  canvas.classList.remove('dragging');
  if (controls) controls.enabled = true;
  invalidate();
}

function selectHex(hex) {
  selected = hex;
  document.querySelector('#inspector').hidden = false;
  document.querySelector('#inspector-title').textContent = hex.title;
  document.querySelector('#energy-value').textContent = `${hex.fields.energy} / 100`;
  document.querySelector('#energy-bar').style.width = `${hex.fields.energy}%`;
  document.querySelector('#cluster-value').textContent = clusterById.get(hex.clusterId).title;
  document.querySelector('#status-value').textContent = hex.fields.status;
  document.querySelector('#description-value').textContent = hex.description;
  invalidate();
}

function resetCamera() {
  if (!camera) return;
  const mobile = innerWidth < 760;
  camera.position.set(0, mobile ? 24 : 19, mobile ? 24 : 21);
  camera.zoom = mobile ? .46 : innerWidth < 1100 ? .48 : .64;
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();
}

function resize() {
  if (!renderer || !camera) return;
  const aspect = innerWidth / innerHeight;
  const height = 17;
  camera.left = -height * aspect / 2;
  camera.right = height * aspect / 2;
  camera.top = height / 2;
  camera.bottom = -height / 2;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.setSize(innerWidth, innerHeight, false);
  invalidate();
}

function updateDebug() {
  const el = document.querySelector('#debug');
  if (el.hidden || !renderer) return;
  const sorted = [...clockSamples].sort((a, b) => a - b);
  const p95 = sorted[Math.floor(sorted.length * .95)] || 0;
  const median = sorted[Math.floor(sorted.length * .5)] || 0;
  el.innerHTML = `calls ${renderer.info.render.calls}<br>triangles ${renderer.info.render.triangles.toLocaleString()}<br>textures ${renderer.info.memory.textures}<br>dpr ${renderer.getPixelRatio().toFixed(2)}<br>frame med ${median.toFixed(1)} ms<br>frame p95 ${p95.toFixed(1)} ms`;
}

function showFallback(error) {
  console.error(error);
  canvas.hidden = true;
  labelsRoot.hidden = true;
  const fallback = document.querySelector('#fallback');
  fallback.hidden = false;
  const list = document.querySelector('#fallback-list');
  list.className = 'fallback-list';
  map.hexagons.forEach((hex) => { const item = document.createElement('article'); item.innerHTML = `<strong>${hex.title}</strong><br><small>${clusterById.get(hex.clusterId).title}</small>`; list.append(item); });
}

boot();
