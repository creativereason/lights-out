// Best-lap ghost (T-603). Pure logic, no DOM. A lap is { samples, hz, lapS, lengthM }.
// `samples` is a flat array, four numbers per sample: z (wrapped), x, steer, open (0 or 1).
// Sample i belongs to time i / hz since the start line crossing.
import { CONFIG } from '../config.js';

const STRIDE = 4;

export function storageKey(trackId, config = CONFIG.ghost) {
  return `${config.storagePrefix}${trackId}`;
}

export function createRecorder(config = CONFIG.ghost, lengthM = 0) {
  let samples = [];
  let lapS = 0;
  return {
    start() {
      samples = [];
      lapS = 0;
    },
    /** t: seconds since the start line crossing. Keeps one sample per 1/hz. */
    sample(t, z, x, steer, open) {
      if (t < 0) return;
      lapS = Math.max(lapS, t);
      if (t * config.hz + 1e-9 < samples.length / STRIDE) return;
      samples.push(z, x, steer, open ? 1 : 0);
    },
    lap() {
      return { samples: samples.slice(), hz: config.hz, lapS, lengthM };
    },
  };
}

function wrap(z, lengthM) {
  const m = z % lengthM;
  return m < 0 ? m + lengthM : m;
}

/** Interpolated state at time t, or null past the end of the lap (or for an empty lap). */
export function ghostAt(lap, t) {
  const n = lap?.samples ? Math.floor(lap.samples.length / STRIDE) : 0;
  if (n === 0 || t > lap.lapS + 1e-9) return null;
  const f = Math.max(0, t) * lap.hz;
  const i = Math.min(n - 1, Math.floor(f));
  const j = Math.min(n - 1, i + 1);
  const k = f - i > 1 ? 1 : f - i;
  const s = lap.samples;
  const a = i * STRIDE;
  const b = j * STRIDE;
  let dz = s[b] - s[a];
  if (lap.lengthM > 0) {
    const half = lap.lengthM / 2;
    if (dz > half) dz -= lap.lengthM;
    else if (dz < -half) dz += lap.lengthM;
  }
  const z = s[a] + dz * k;
  return {
    z: lap.lengthM > 0 ? wrap(z, lap.lengthM) : z,
    x: s[a + 1] + (s[b + 1] - s[a + 1]) * k,
    steer: s[a + 2] + (s[b + 2] - s[a + 2]) * k,
    open: s[a + 3] >= 0.5,
  };
}

/** Compact string: "v;hz;lapS;lengthM;z,x,steer,open z,x,steer,open ...". */
export function encodeLap(lap, config = CONFIG.ghost) {
  const parts = [];
  const s = lap.samples;
  for (let i = 0; i + STRIDE <= s.length; i += STRIDE) {
    parts.push(`${+s[i].toFixed(2)},${+s[i + 1].toFixed(3)},${+s[i + 2].toFixed(3)},${s[i + 3] ? 1 : 0}`);
  }
  return `${config.version};${lap.hz};${+lap.lapS.toFixed(3)};${+lap.lengthM.toFixed(2)};${parts.join(' ')}`;
}

/** Inverse of encodeLap. Returns null for bad data or another version. */
export function decodeLap(str, config = CONFIG.ghost) {
  if (typeof str !== 'string') return null;
  const head = str.split(';');
  if (head.length !== 5 || Number(head[0]) !== config.version) return null;
  const hz = Number(head[1]);
  const lapS = Number(head[2]);
  const lengthM = Number(head[3]);
  if (!(hz > 0) || !(lapS > 0) || !(lengthM > 0)) return null;
  const samples = [];
  for (const rec of head[4].split(' ')) {
    const f = rec.split(',');
    if (f.length !== STRIDE) return null;
    for (const v of f) {
      const n = Number(v);
      if (v === '' || !Number.isFinite(n)) return null;
      samples.push(n);
    }
  }
  if (samples.length === 0) return null;
  return { samples, hz, lapS, lengthM };
}

/** True when `candidate` should replace `stored` (no stored lap, or strictly faster). */
export function isBetterLap(candidate, stored) {
  if (!candidate || !(candidate.lapS > 0) || candidate.samples.length === 0) return false;
  return !stored || candidate.lapS < stored.lapS;
}

export function loadGhost(storage, trackId, config = CONFIG.ghost) {
  try {
    return decodeLap(storage?.getItem(storageKey(trackId, config)), config);
  } catch {
    return null;
  }
}

/** Save `lap` if it beats the stored one. Returns the lap now stored (or null). */
export function saveIfBest(storage, trackId, lap, config = CONFIG.ghost) {
  const stored = loadGhost(storage, trackId, config);
  if (!isBetterLap(lap, stored)) return stored;
  try {
    storage?.setItem(storageKey(trackId, config), encodeLap(lap, config));
  } catch { /* quota or private mode: keep playing */ }
  return lap;
}
