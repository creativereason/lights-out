// Collision sounds (T-309): a thud for a car bump, a crunch for a spin, a knock for a prop hit.
// Filtered noise bursts, Web Audio only. Contract: docs/tasks/T-309.md.

import { CONFIG } from '../config.js';
import { defaultAudioContextFactory } from './audioContext.js';

// Web Audio ramps cannot reach zero. This is the silent floor for exponential fades.
const SILENCE = 0.0001;

/**
 * Create the collision sound.
 * `play(events)` takes the array returned by resolveCollisions(). Each kind is
 * rate-limited by `impactMinGapSeconds` on the context clock.
 * `audioContextFactory` returns an AudioContext-like object, or nothing.
 */
export function createImpactSound(config = CONFIG.audio, audioContextFactory = defaultAudioContextFactory()) {
  let ctx = null;
  let created = false;
  let disposed = false;
  let muted = config.muted;
  const lastPlayed = { bump: -Infinity, spin: -Infinity, knock: -Infinity };

  function getContext() {
    if (disposed) return null;
    if (!created) {
      created = true;
      try {
        ctx = audioContextFactory ? audioContextFactory() || null : null;
      } catch {
        ctx = null;
      }
    }
    return ctx;
  }

  // One noise burst through a lowpass filter with a short fade out.
  function burst(audio, seconds, cutoffHz, gainScale) {
    const t = audio.currentTime;
    const frames = Math.max(1, Math.floor(seconds * audio.sampleRate));
    const buffer = audio.createBuffer(1, frames, audio.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1;
    const src = audio.createBufferSource();
    src.buffer = buffer;
    const filter = audio.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoffHz;
    const gain = audio.createGain();
    gain.gain.setValueAtTime(config.volume * gainScale, t);
    gain.gain.exponentialRampToValueAtTime(SILENCE, t + seconds);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(audio.destination);
    src.start(t);
    src.stop(t + seconds);
  }

  // Rate-limit per kind, then play. Returns nothing.
  function cue(kind) {
    const audio = getContext();
    if (!audio) return;
    const t = audio.currentTime;
    if (t - lastPlayed[kind] < config.impactMinGapSeconds) return;
    lastPlayed[kind] = t;
    if (kind === 'bump') burst(audio, config.bumpSeconds, config.bumpCutoffHz, config.bumpGain);
    else if (kind === 'spin') burst(audio, config.spinSeconds, config.spinCutoffHz, config.spinGain);
    else burst(audio, config.propSeconds, config.propCutoffHz, config.propGain);
  }

  // A car bump plays the thud. A prop hit plays the knock. A spin adds the crunch.
  function play(events) {
    if (disposed || muted || !Array.isArray(events) || events.length === 0) return;
    for (const ev of events) {
      if (!ev) continue;
      cue(ev.type === 'prop' ? 'knock' : 'bump');
      if (ev.spun) cue('spin');
    }
  }

  // Browsers block audio until a user gesture. Call this from the first keydown.
  function unlock() {
    const audio = getContext();
    if (!audio || audio.state !== 'suspended' || typeof audio.resume !== 'function') return;
    try {
      const result = audio.resume();
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch {
      // The next gesture tries again.
    }
  }

  function setMuted(value) {
    muted = Boolean(value);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    const audio = ctx;
    ctx = null;
    if (audio && typeof audio.close === 'function') {
      try {
        const result = audio.close();
        if (result && typeof result.catch === 'function') result.catch(() => {});
      } catch {
        // Already closed.
      }
    }
  }

  return { play, unlock, setMuted, dispose };
}
