// An AudioParam stand-in that records setTargetAtTime values (T-602).
function param() {
  return { value: 0, targets: [], setTargetAtTime(v) { this.targets.push(v); this.value = v; } };
}

// Fake AudioContext for the audio tests. Records what was created so tests can count cues.
export function fakeAudioContext(state = 'suspended') {
  const oscs = [];
  const filters = [];
  const sources = [];
  const gains = [];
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
    gains,
    resume() { this.resumeCalls++; this.state = 'running'; return Promise.resolve(); },
    close() { this.closed = true; return Promise.resolve(); },
    createOscillator() {
      const osc = { type: 'sine', frequency: param(), connect() {}, start() {}, stop() {} };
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
      const f = { type: 'lowpass', frequency: param(), Q: { value: 0 }, connect() {} };
      filters.push(f);
      return f;
    },
    createGain() {
      const node = {
        gain: {
          value: 0,
          targets: [],
          setValueAtTime() {},
          linearRampToValueAtTime() {},
          exponentialRampToValueAtTime() {},
          setTargetAtTime(v) { this.targets.push(v); this.value = v; },
        },
        connect() {},
      };
      gains.push(node);
      return node;
    },
  };
  return ctx;
}
