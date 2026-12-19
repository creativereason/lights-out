// One shared AudioContext for every audio module (T-309). Contract: docs/tasks/T-309.md.

/** The default factory: a real AudioContext when the browser has one, otherwise none. */
export function defaultAudioContextFactory() {
  if (typeof AudioContext !== 'undefined') return () => new AudioContext();
  if (typeof webkitAudioContext !== 'undefined') return () => new webkitAudioContext();
  return null;
}

/**
 * Returns a getter that creates the context once, on first call, and returns the same one after.
 * Pass the getter as `audioContextFactory` to every sound module so they share one context.
 * Returns null when there is no context to make.
 */
export function sharedAudioContext(factory = defaultAudioContextFactory()) {
  let ctx = null;
  let created = false;
  return function getAudioContext() {
    if (!created) {
      created = true;
      try {
        ctx = factory ? factory() || null : null;
      } catch {
        ctx = null;
      }
    }
    return ctx;
  };
}
