import { describe, it, expect } from 'vitest';
import { sharedAudioContext } from '../../src/audio/audioContext.js';

describe('sharedAudioContext', () => {
  it('creates the context once and returns it every time', () => {
    let made = 0;
    const get = sharedAudioContext(() => {
      made++;
      return { id: made };
    });
    const a = get();
    expect(get()).toBe(a);
    expect(made).toBe(1);
  });

  it('returns null when the factory returns nothing or throws', () => {
    expect(sharedAudioContext(() => null)()).toBeNull();
    expect(sharedAudioContext(() => { throw new Error('x'); })()).toBeNull();
    expect(sharedAudioContext(null)()).toBeNull();
  });
});
