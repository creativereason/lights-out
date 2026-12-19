// Fake AudioContext for the audio tests. Records what was created so tests can count cues.
export function fakeAudioContext(state = 'suspended') {
  const oscs = [];
  const filters = [];
  const sources = [];
  const ctx = {
    currentTime: 0,
    sampleRate: 1000,
    state,
    destination: {},
    resumeCalls: 0,
    closed: false,
    oscs,
    filters,
    sources,
    resume() { this.resumeCalls++; this.state = 'running'; return Promise.resolve(); },
    close() { this.closed = true; return Promise.resolve(); },
    createOscillator() {
      const osc = { type: 'sine', frequency: { value: 0 }, connect() {}, start() {}, stop() {} };
      oscs.push(osc);
      return osc;
    },
    createBuffer(channels, length) {
      const data = new Float32Array(length);
      return { getChannelData: () => data };
    },
    createBufferSource() {
      const src = { buffer: null, connect() {}, start() {}, stop() {} };
      sources.push(src);
      return src;
    },
    createBiquadFilter() {
      const f = { type: 'lowpass', frequency: { value: 0 }, connect() {} };
      filters.push(f);
      return f;
    },
    createGain() {
      return {
        gain: {
          value: 0,
          setValueAtTime() {},
          linearRampToValueAtTime() {},
          exponentialRampToValueAtTime() {},
        },
        connect() {},
      };
    },
  };
  return ctx;
}
