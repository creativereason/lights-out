// Dev page for T-103: renders Valle with the road renderer, no game loop.
import valle from '../src/data/tracks/valle.json';
import { buildSegments, findSegment, renderRoad } from '../src/engine/road.js';
import { BROADCAST } from '../src/theme/broadcast.js';

const canvas = document.getElementById('view');
const ctx = canvas.getContext('2d');
const viewport = { width: canvas.width, height: canvas.height };
const segments = buildSegments(valle);
const lap = valle.length_m;

const ui = {
  z: document.getElementById('z'),
  x: document.getElementById('x'),
  auto: document.getElementById('auto'),
  speed: document.getElementById('speed'),
  speedVal: document.getElementById('speedVal'),
  jump: document.getElementById('jump'),
  info: document.getElementById('info'),
};

const params = new URLSearchParams(location.search);
const camera = { z: Number(params.get('z') ?? 0), x: Number(params.get('x') ?? 0) };
// Optional ?h= camera height in meters for tuning; omitted means the road default.
if (params.has('h')) camera.height = Number(params.get('h'));
ui.z.max = String(lap);

for (const s of valle.sections) {
  const opt = document.createElement('option');
  opt.value = String(s.start_m);
  opt.textContent = `${s.id} (${s.start_m} m)`;
  ui.jump.append(opt);
}

ui.z.addEventListener('input', () => { camera.z = Number(ui.z.value); });
ui.x.addEventListener('input', () => { camera.x = Number(ui.x.value); });
ui.speed.addEventListener('input', () => { ui.speedVal.textContent = ui.speed.value; });
ui.jump.addEventListener('change', () => { camera.z = Number(ui.jump.value); });

const held = new Set();
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') { ui.auto.checked = !ui.auto.checked; e.preventDefault(); return; }
  if (e.code.startsWith('Arrow')) { held.add(e.code); e.preventDefault(); }
});
window.addEventListener('keyup', (e) => held.delete(e.code));

let last = performance.now();
let fps = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  fps = fps ? fps * 0.9 + (1 / Math.max(dt, 1e-3)) * 0.1 : 60;

  const speed = Number(ui.speed.value);
  if (ui.auto.checked) camera.z += speed * dt;
  if (held.has('ArrowUp')) camera.z += speed * dt;
  if (held.has('ArrowDown')) camera.z -= speed * dt;
  if (held.has('ArrowLeft')) camera.x -= 1.5 * dt;
  if (held.has('ArrowRight')) camera.x += 1.5 * dt;
  camera.z = ((camera.z % lap) + lap) % lap;
  camera.x = Math.max(-2, Math.min(2, camera.x));
  ui.z.value = String(camera.z);
  ui.x.value = String(camera.x);

  const projected = renderRoad(ctx, segments, camera, viewport, BROADCAST);
  const seg = findSegment(segments, camera.z);
  ui.info.textContent =
    `z ${camera.z.toFixed(0)} m · x ${camera.x.toFixed(2)} · section ${seg.sectionId}` +
    ` (curve ${seg.curve}, elev ${seg.y1.toFixed(1)} m${seg.aeroZone ? ', aero zone' : ''})` +
    ` · ${projected.length} segments · ${fps.toFixed(0)} fps`;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
