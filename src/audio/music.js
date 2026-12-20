// Victory music (T-321): an original fanfare and looping tune, synthesized. No audio files.
// Written for this game. It is not a national anthem, a broadcast theme or any known song.
//
// The tune: G major, 132 BPM, 4/4. A two-bar fanfare, then a 16-bar loop of two 8-bar sections.
//   A (bars 1-8): G Em C D | G Bm C D, a bright arpeggio line that climbs to C6 in bar 7.
//   B (bars 9-16): C D Bm Em | C D G D, longer notes with a lift into the repeat.
// Lead (square plus a detuned saw), bass (saw through a low-pass), kick (sine), snare and hats (noise).
// A scheduler looks 100 ms ahead of AudioContext.currentTime, so timing does not depend on frame rate.

import { CONFIG } from '../config.js';
import { defaultAudioContextFactory } from './audioContext.js';

const BEATS_PER_BAR = 4;
const EIGHTH = 0.5; // beats

const SEMITONE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** MIDI note number from a name like 'F#5' or 'Bb3'. */
export function midiOf(name) {
  const m = /^([A-G])(#|b)?(-?\d)$/.exec(name);
  if (!m) throw new Error(`bad note name ${name}`);
  return 12 * (Number(m[3]) + 1) + SEMITONE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}

/** Frequency in Hz of a MIDI note (A4 = 440). */
export function noteHz(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// ---- Note data. Melody bars are lists of [note, length in eighths]; a bar adds up to 8. null is a rest. ----
const FANFARE = {
  bpm: 132,
  melody: [
    [['D5', 1], ['D5', 1], ['G5', 2], ['D5', 1], ['G5', 1], ['B5', 2]],
    [['D6', 6], [null, 2]],
  ],
  roots: ['G2', 'G2'],
  drums: ['roll', 'crash'],
};

const PODIUM = {
  bpm: 132,
  melody: [[['D5', 1], ['G5', 1], ['B5', 2], ['D6', 4]]],
  roots: ['G2'],
  drums: ['crash'],
};

const TUNE = {
  bpm: 132,
  melody: [
    // A
    [['B4', 1], ['D5', 1], ['G5', 2], ['F#5', 1], ['D5', 1], ['B4', 2]],
    [['E5', 1], ['G5', 1], ['E5', 2], ['D5', 1], ['B4', 1], ['G4', 2]],
    [['C5', 1], ['E5', 1], ['G5', 2], ['E5', 1], ['C5', 1], ['E5', 2]],
    [['D5', 1], ['F#5', 1], ['A5', 2], ['F#5', 2], ['D5', 2]],
    [['B4', 1], ['D5', 1], ['G5', 2], ['A5', 1], ['G5', 1], ['F#5', 2]],
    [['D5', 1], ['F#5', 1], ['B5', 2], ['A5', 1], ['F#5', 1], ['D5', 2]],
    [['E5', 2], ['G5', 2], ['C6', 2], ['B5', 1], ['A5', 1]],
    [['G5', 2], ['F#5', 2], ['A5', 1], ['F#5', 1], ['D5', 2]],
    // B
    [['E5', 3], ['D5', 1], ['C5', 2], ['E5', 2]],
    [['D5', 3], ['C5', 1], ['A4', 2], ['D5', 2]],
    [['D5', 1], ['F#5', 2], ['D5', 1], ['B4', 2], ['D5', 2]],
    [['G5', 3], ['F#5', 1], ['E5', 2], ['B4', 2]],
    [['C5', 1], ['E5', 1], ['G5', 2], ['E5', 2], ['C5', 2]],
    [['D5', 1], ['F#5', 1], ['A5', 2], ['G5', 1], ['F#5', 1], ['E5', 2]],
    [['D5', 2], ['G5', 2], ['B5', 2], ['G5', 2]],
    [['A5', 2], ['F#5', 1], ['E5', 1], ['D5', 2], [null, 2]],
  ],
  roots: ['G2', 'E2', 'C3', 'D3', 'G2', 'B2', 'C3', 'D3', 'C3', 'D3', 'B2', 'E2', 'C3', 'D3', 'G2', 'D3'],
  drums: Array(16).fill('groove'),
};

// Bass hits per bar: [eighth index, semitones above the root, length in eighths].
const BASS_PATTERN = [[0, 0, 1.6], [2, 0, 1.2], [3, 12, 0.8], [4, 0, 1.6], [6, 0, 1.2], [7, 12, 0.8]];
// Drum patterns: eighth indices per drum. 'roll' is a snare roll, 'crash' a kick and open hat on beat 1.
const DRUMS = {
  groove: { kick: [0, 3, 4], snare: [2, 6], hat: [1, 3, 5, 7] },
  roll: { snare: [0, 1, 2, 3, 4, 5, 6, 7] },
  crash: { kick: [0], hat: [0] },
};

/** Turn one section's note data into time-ordered events, in beats from the section start. */
export function buildEvents(section) {
  const events = [];
  section.melody.forEach((bar, b) => {
    const base = b * BEATS_PER_BAR;
    let at = 0;
    for (const [name, eighths] of bar) {
      if (name) events.push({ beat: base + at * EIGHTH, voice: 'lead', midi: midiOf(name), beats: eighths * EIGHTH * 0.92, vel: 1 });
      at += eighths;
    }
    const root = midiOf(section.roots[b]);
    for (const [idx, up, eighths] of BASS_PATTERN) {
      events.push({ beat: base + idx * EIGHTH, voice: 'bass', midi: root + up, beats: eighths * EIGHTH * 0.8, vel: up ? 0.7 : 1 });
    }
    const pattern = DRUMS[section.drums[b]] ?? {};
    for (const [voice, idxs] of Object.entries(pattern)) {
      for (const idx of idxs) events.push({ beat: base + idx * EIGHTH, voice, midi: 0, beats: 0.25, vel: section.drums[b] === 'crash' && voice === 'hat' ? 1 : 0.85 });
    }
  });
  events.sort((a, b) => a.beat - b.beat);
  return { events, beats: section.melody.length * BEATS_PER_BAR };
}

function buildSong(intro, loop) {
  const i = buildEvents(intro);
  const l = loop ? buildEvents(loop) : null;
  return { bpm: intro.bpm, intro: i.events, introBeats: i.beats, loop: l ? l.events : null, loopBeats: l ? l.beats : 0 };
}

/** Songs by name. `win` is the fanfare then the loop; `podium` is a short fanfare only. */
export const SONGS = {
  win: buildSong(FANFARE, TUNE),
  podium: buildSong(PODIUM, null),
};

/**
 * What a finishing position gets: the music (a SONGS key or null), the crowd celebration
 * (a CONFIG.audio.crowdLife.celebrations key or null) and whether to cheer at the line.
 */
export function celebrationFor(position) {
  if (!Number.isFinite(position) || position < 1) return { music: null, crowd: null, cheer: false };
  if (position === 1) return { music: 'win', crowd: 'roar', cheer: true };
  if (position <= 3) return { music: 'podium', crowd: 'applause', cheer: true };
  return { music: null, crowd: 'polite', cheer: true };
}

/**
 * Look-ahead scheduler. Pure: time comes from `now()` and notes go to `play(event, when, seconds)`.
 * Call `update()` every frame; it hands out every event due before `now() + lookahead`.
 * Events more than `lateS` behind the clock are dropped, so a long hitch does not make a pile-up.
 */
export function createScheduler({ now, play, lookahead = CONFIG.audio.music.lookaheadS, lateS = 0.25, loopGapS = 0 }) {
  let song = null;
  let t0 = 0;
  let section = 'intro';
  let index = 0;
  let iteration = 0;
  let done = true;

  function spb() {
    return 60 / song.bpm;
  }
  function sectionStart() {
    if (section === 'intro') return t0;
    return t0 + song.introBeats * spb() + loopGapS + iteration * song.loopBeats * spb();
  }
  function events() {
    return section === 'intro' ? song.intro : song.loop;
  }

  return {
    start(next, at = now()) {
      song = next;
      t0 = at;
      section = 'intro';
      index = 0;
      iteration = 0;
      done = false;
    },
    update() {
      if (done) return 0;
      const horizon = now() + lookahead;
      let sent = 0;
      for (;;) {
        const list = events();
        if (index >= list.length) {
          if (section === 'intro') {
            if (!song.loop) { done = true; break; }
            section = 'loop';
            index = 0;
            iteration = 0;
          } else {
            index = 0;
            iteration += 1;
          }
          continue;
        }
        const ev = list[index];
        const when = sectionStart() + ev.beat * spb();
        if (when >= horizon) break;
        index += 1;
        if (when < now() - lateS) continue;
        play(ev, when, ev.beats * spb());
        sent += 1;
      }
      return sent;
    },
    stop() {
      done = true;
    },
    playing() {
      return !done;
    },
  };
}

/**
 * Create the music player. `play(name)` starts a SONGS key, `stop()` fades it out, `update({ paused })` runs the scheduler.
 * Same shape as the other sound modules: unlock(), setMuted(), dispose(), silent no-ops without a context.
 */
export function createMusic(config = CONFIG.audio, audioContextFactory = defaultAudioContextFactory()) {
  const M = config.music;
  let ctx = null;
  let created = false;
  let disposed = false;
  let muted = config.muted;
  let graph = null;
  let current = null; // song name while playing or fading
  let level = 1;
  let stopped = true;
  const scheduler = createScheduler({
    now: () => (ctx ? ctx.currentTime || 0 : 0),
    play: (ev, when, seconds) => voice(ev, when, seconds),
    lookahead: M.lookaheadS,
    loopGapS: M.loopLead,
  });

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

  function gainNode(audio, value, to) {
    const g = audio.createGain();
    g.gain.value = value;
    g.connect(to);
    return g;
  }

  function filterNode(audio, type, hz, to) {
    const f = audio.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    f.connect(to);
    return f;
  }

  function build(audio) {
    const master = gainNode(audio, 0, audio.destination);
    const leadBus = filterNode(audio, 'lowpass', M.leadCutoffHz, master);
    const bassBus = filterNode(audio, 'lowpass', M.bassCutoffHz, master);
    const kickBus = gainNode(audio, 1, master);
    const snareBus = filterNode(audio, 'highpass', M.drumLowCutHz, master);
    const hatBus = filterNode(audio, 'highpass', M.hatHz, master);
    const rate = audio.sampleRate || 44100;
    const length = Math.max(1, Math.floor(rate));
    const noise = audio.createBuffer(1, length, rate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    return { master, leadBus, bassBus, kickBus, snareBus, hatBus, noise };
  }

  // Param helpers that fall back to a plain set when the param cannot schedule.
  function setAt(param, value, t) {
    if (typeof param.setValueAtTime === 'function') param.setValueAtTime(value, t);
    else param.value = value;
  }
  function rampTo(param, value, t, exp = false) {
    const fn = exp ? param.exponentialRampToValueAtTime : param.linearRampToValueAtTime;
    if (typeof fn === 'function') fn.call(param, value, t);
    else param.value = value;
  }

  function tone(type, hz, when, seconds, peak, bus, attack = 0.012, release = 0.06) {
    const audio = ctx;
    const env = audio.createGain();
    setAt(env.gain, 0, when);
    rampTo(env.gain, peak, when + attack);
    setAt(env.gain, peak * 0.75, when + attack + 0.05);
    setAt(env.gain, peak * 0.75, when + seconds);
    rampTo(env.gain, 0, when + seconds + release);
    env.connect(bus);
    const osc = audio.createOscillator();
    osc.type = type;
    osc.frequency.value = hz;
    osc.connect(env);
    osc.start(when);
    osc.stop(when + seconds + release + 0.02);
    return osc;
  }

  function burst(g, when, seconds, peak, bus) {
    const audio = ctx;
    const env = audio.createGain();
    setAt(env.gain, peak, when);
    rampTo(env.gain, 0.0001, when + seconds, true);
    env.connect(bus);
    const src = audio.createBufferSource();
    src.buffer = g.noise;
    src.connect(env);
    src.start(when, Math.random() * 0.5);
    src.stop(when + seconds + 0.02);
  }

  function voice(ev, when, seconds) {
    const g = graph;
    if (!g || !ctx) return;
    const gain = M;
    const v = ev.vel;
    switch (ev.voice) {
      case 'lead': {
        const hz = noteHz(ev.midi);
        tone('square', hz, when, seconds, gain.leadGain * v, g.leadBus);
        tone('sawtooth', hz * gain.leadDetune, when, seconds, gain.leadGain * 0.45 * v, g.leadBus);
        break;
      }
      case 'bass':
        tone('sawtooth', noteHz(ev.midi), when, seconds, gain.bassGain * v, g.bassBus, 0.008, 0.04);
        break;
      case 'kick': {
        const env = ctx.createGain();
        setAt(env.gain, gain.kickGain * v, when);
        rampTo(env.gain, 0.0001, when + 0.2, true);
        env.connect(g.kickBus);
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        setAt(osc.frequency, 150, when);
        rampTo(osc.frequency, 45, when + 0.12, true);
        osc.connect(env);
        osc.start(when);
        osc.stop(when + 0.22);
        break;
      }
      case 'snare':
        burst(g, when, 0.13, gain.snareGain * v, g.snareBus);
        break;
      case 'hat':
        burst(g, when, 0.045, gain.hatGain * v, g.hatBus);
        break;
      default:
    }
  }

  /** Start a song by SONGS key. A tune already playing is replaced. No-op when muted or without a context. */
  function play(name) {
    if (disposed || muted) return false;
    const song = SONGS[name];
    if (!song) return false;
    const audio = getContext();
    if (!audio) return false;
    if (!graph) graph = build(audio);
    current = name;
    level = name === 'win' ? 1 : M.podiumGain;
    stopped = false;
    scheduler.start(song, (audio.currentTime || 0) + 0.05);
    return true;
  }

  function update(state = {}) {
    if (disposed || !graph || !ctx) return;
    const audio = ctx;
    const live = !muted && !stopped && !state.paused;
    const target = live ? config.volume * M.gain * level : 0;
    const seconds = stopped ? M.stopFadeSeconds : M.fadeSeconds;
    if (typeof graph.master.gain.setTargetAtTime === 'function') graph.master.gain.setTargetAtTime(target, audio.currentTime, seconds / 3);
    else graph.master.gain.value = target;
    if (!stopped) scheduler.update();
    if (stopped) current = null;
  }

  /** Fade the music out and stop scheduling. */
  function stop() {
    stopped = true;
    scheduler.stop();
  }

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
    if (muted) stop();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    scheduler.stop();
    const audio = ctx;
    ctx = null;
    graph = null;
    if (audio && typeof audio.close === 'function') {
      try {
        const result = audio.close();
        if (result && typeof result.catch === 'function') result.catch(() => {});
      } catch {
        // Already closed.
      }
    }
  }

  return { play, stop, update, unlock, setMuted, dispose, playing: () => scheduler.playing(), current: () => current };
}
