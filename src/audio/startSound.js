// Start-lights sound (T-309). Web Audio synth only: beeps as lights come on,
// a lights-out cue, and a jump-start buzz. Contract: docs/tasks/T-309.md.

import { CONFIG } from '../config.js';
import { defaultAudioContextFactory } from './audioContext.js';

// Web Audio ramps cannot reach zero. This is the silent floor for exponential fades.
const SILENCE = 0.0001;

/**
 * Create the start-lights sound.
 * `audioContextFactory` returns an AudioContext-like object, or nothing.
 * Passing one that returns nothing makes every method a silent no-op.
 */
export function createStartSound(config = CONFIG.audio, audioContextFactory = defaultAudioContextFactory()) {
  let ctx = null;
  let created = false;
  let disposed = false;

  // Previous state, so each cue plays once.
  let prevPhase = 'idle';
  let prevLights = 0;
  let jumpPlayed = false;

  let muted = config.muted;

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

  // One cue: an oscillator through a short attack and exponential fade.
  function play(type, hz, seconds) {
    if (muted) return;
    const audio = getContext();
    if (!audio) return;
    const t = audio.currentTime;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type;
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(config.volume, t + config.attackSeconds);
    gain.gain.exponentialRampToValueAtTime(SILENCE, t + seconds);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(t);
    osc.stop(t + seconds);
  }

  function beep() {
    play('square', config.beepHz, config.beepSeconds);
  }

  function goCue() {
    play('sine', config.goHz, config.goSeconds);
  }

  function jumpBuzz() {
    play('sawtooth', config.jumpHz, config.jumpSeconds);
  }

  // Compare with the previous state and play what is new.
  function update(startState) {
    if (disposed || !startState) return;
    const { phase, lightsOn, jumpStart } = startState;

    // A reset back to idle re-arms every cue.
    if (phase === 'idle') {
      prevPhase = 'idle';
      prevLights = 0;
      jumpPlayed = false;
      return;
    }

    if (jumpStart && !jumpPlayed) {
      jumpPlayed = true;
      jumpBuzz();
    }

    if (lightsOn > prevLights) {
      for (let i = prevLights; i < lightsOn; i++) beep();
    }
    prevLights = Math.max(prevLights, lightsOn);

    if (phase === 'go' && prevPhase !== 'go') goCue();
    prevPhase = phase;
  }

  // Browsers block audio until a user gesture. Call this from the first keydown.
  function unlock() {
    const audio = getContext();
    if (!audio || audio.state !== 'suspended' || typeof audio.resume !== 'function') return;
    try {
      const result = audio.resume();
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch {
      // Ignore: the next gesture tries again.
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

  return { update, unlock, setMuted, dispose };
}
