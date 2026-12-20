import { describe, it, expect } from 'vitest';
import { CONFIG } from '../../src/config.js';
import { createMusic, createScheduler, celebrationFor, SONGS, buildEvents, midiOf, noteHz } from '../../src/audio/music.js';
import { fakeAudioContextFull } from './fakeAudioContext.js';

describe('notes', () => {
  it('maps names to MIDI and Hz', () => {
    expect(midiOf('A4')).toBe(69);
    expect(midiOf('F#5')).toBe(78);
    expect(midiOf('C3')).toBe(48);
    expect(noteHz(69)).toBeCloseTo(440);
    expect(noteHz(81)).toBeCloseTo(880);
    expect(() => midiOf('H9')).toThrow();
  });
});

describe('song data', () => {
  it('has a 2-bar fanfare and a 16-bar loop at 120-140 BPM, every bar full', () => {
    const win = SONGS.win;
    expect(win.bpm).toBeGreaterThanOrEqual(120);
    expect(win.bpm).toBeLessThanOrEqual(140);
    expect(win.introBeats).toBe(8);
    expect(win.loopBeats).toBe(64);
    expect(SONGS.podium.loop).toBeNull();
    expect(SONGS.podium.introBeats).toBe(4);
    for (const song of [win, SONGS.podium]) {
      for (const list of [song.intro, song.loop ?? []]) {
        for (let i = 1; i < list.length; i++) expect(list[i].beat).toBeGreaterThanOrEqual(list[i - 1].beat);
      }
    }
    const voices = new Set(win.loop.map((e) => e.voice));
    for (const v of ['lead', 'bass', 'kick', 'snare', 'hat']) expect(voices.has(v)).toBe(true);
  });
  it('keeps every lead note inside its bar and in the key of G', () => {
    const { events } = buildEvents({ bpm: 132, melody: [[['G5', 4], ['F#5', 4]]], roots: ['G2'], drums: ['groove'] });
    const lead = events.filter((e) => e.voice === 'lead');
    expect(lead.map((e) => e.beat)).toEqual([0, 2]);
    const inG = new Set([0, 2, 4, 6, 7, 9, 11]);
    for (const e of SONGS.win.loop.filter((x) => x.voice === 'lead')) expect(inG.has(e.midi % 12)).toBe(true);
  });
});

describe('createScheduler', () => {
  function run(song, { loopGapS = 0 } = {}) {
    const clock = { t: 10 };
    const played = [];
    const s = createScheduler({ now: () => clock.t, play: (ev, when) => played.push({ ev, when }), lookahead: 0.1, loopGapS });
    s.start(song, 10);
    return { clock, played, s };
  }
  const beat = 60 / SONGS.win.bpm;

  it('schedules only what falls inside the look-ahead, at the right times', () => {
    const { clock, played, s } = run(SONGS.win);
    s.update();
    expect(played.length).toBeGreaterThan(0);
    for (const p of played) expect(p.when).toBeLessThan(10.1);
    expect(played[0].when).toBeCloseTo(10);
    const first = played.length;
    s.update(); // same clock: nothing new
    expect(played.length).toBe(first);
    clock.t = 10 + beat;
    s.update();
    const next = played.slice(first);
    expect(next.length).toBeGreaterThan(0);
    for (const p of next) expect(p.when).toBeGreaterThanOrEqual(10.1 - 1e-9);
    for (const p of next) expect(p.when).toBeLessThan(10 + beat + 0.1);
  });

  it('is independent of the frame rate', () => {
    const times = (dt) => {
      const { clock, played, s } = run(SONGS.win);
      for (let t = 10; t < 10 + 6; t += dt) {
        clock.t = t;
        s.update();
      }
      return played.map((p) => p.when.toFixed(4)).join(',');
    };
    expect(times(1 / 30)).toBe(times(1 / 144));
  });

  it('plays the fanfare, then loops the tune again and again', () => {
    const { clock, played, s } = run(SONGS.win);
    const introEnd = 10 + SONGS.win.introBeats * beat;
    const loopLen = SONGS.win.loopBeats * beat;
    for (let t = 10; t < introEnd + loopLen * 2 + 1; t += 1 / 60) {
      clock.t = t;
      s.update();
    }
    const firstLead = SONGS.win.loop.find((e) => e.voice === 'lead');
    const starts = played.filter((p) => p.ev === firstLead).map((p) => p.when);
    expect(starts.length).toBeGreaterThanOrEqual(3);
    expect(starts[0]).toBeCloseTo(introEnd + firstLead.beat * beat, 3);
    expect(starts[1] - starts[0]).toBeCloseTo(loopLen, 3);
    expect(played.filter((p) => p.when < introEnd).every((p) => SONGS.win.intro.includes(p.ev))).toBe(true);
  });

  it('plays a one-shot fanfare once and finishes', () => {
    const { clock, played, s } = run(SONGS.podium);
    for (let t = 10; t < 20; t += 1 / 60) {
      clock.t = t;
      s.update();
    }
    expect(played.length).toBe(SONGS.podium.intro.length);
    expect(s.playing()).toBe(false);
  });

  it('stops, and skips notes it is too late for', () => {
    const { clock, played, s } = run(SONGS.win);
    s.update();
    s.stop();
    const n = played.length;
    clock.t = 30;
    s.update();
    expect(played.length).toBe(n);
    const late = run(SONGS.win);
    late.clock.t = 12; // 2 s late
    late.s.update();
    expect(late.played.every((p) => p.when >= 12 - 0.25)).toBe(true);
  });
});

describe('celebrationFor', () => {
  it('wins the tune and a roar, podium a short fanfare and applause, the rest polite applause', () => {
    expect(celebrationFor(1)).toEqual({ music: 'win', crowd: 'roar', cheer: true });
    expect(celebrationFor(2)).toEqual({ music: 'podium', crowd: 'applause', cheer: true });
    expect(celebrationFor(3).music).toBe('podium');
    expect(celebrationFor(4)).toEqual({ music: null, crowd: 'polite', cheer: true });
    expect(celebrationFor(12).music).toBeNull();
    expect(celebrationFor(null)).toEqual({ music: null, crowd: null, cheer: false });
  });
});

describe('createMusic', () => {
  it('is a silent no-op without a context', () => {
    for (const factory of [() => null, null]) {
      const m = createMusic(CONFIG.audio, factory);
      expect(m.play('win')).toBe(false);
      expect(() => {
        m.update({ paused: false });
        m.stop();
        m.unlock();
        m.setMuted(true);
        m.dispose();
      }).not.toThrow();
    }
  });

  it('plays notes as the clock advances, only creating one-shot voices, and stops with a fade', () => {
    const ctx = fakeAudioContextFull();
    const m = createMusic(CONFIG.audio, () => ctx);
    expect(m.play('nonsense')).toBe(false);
    expect(m.play('win')).toBe(true);
    const buses = ctx.gains.length;
    expect(buses).toBeGreaterThan(0);
    for (let i = 0; i < 600; i++) {
      ctx.currentTime = i / 60;
      m.update({ paused: false });
    }
    expect(ctx.oscs.length).toBeGreaterThan(40);
    const master = ctx.gains[0].gain;
    expect(master.targets.at(-1)).toBeCloseTo(CONFIG.audio.volume * CONFIG.audio.music.gain);
    m.update({ paused: true });
    expect(master.targets.at(-1)).toBe(0);
    m.update({ paused: false });
    const oscs = ctx.oscs.length;
    m.stop();
    expect(m.playing()).toBe(false);
    ctx.currentTime += 1;
    m.update({ paused: false });
    expect(master.targets.at(-1)).toBe(0);
    expect(ctx.oscs.length).toBe(oscs);
  });

  it('plays the podium fanfare quieter than a win, and not when muted', () => {
    const ctx = fakeAudioContextFull();
    const m = createMusic(CONFIG.audio, () => ctx);
    m.play('podium');
    m.update({});
    const master = ctx.gains[0].gain;
    expect(master.targets.at(-1)).toBeCloseTo(CONFIG.audio.volume * CONFIG.audio.music.gain * CONFIG.audio.music.podiumGain);
    const muted = createMusic({ ...CONFIG.audio, muted: true }, () => fakeAudioContextFull());
    expect(muted.play('win')).toBe(false);
  });
});
