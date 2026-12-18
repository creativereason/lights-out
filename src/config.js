// Every tuning number. T-106. Names stay stable; tuning tasks change values only.

export const CONFIG = {
  // Fixed-step loop (T-108).
  loop: { step: 1 / 60, maxFrameTime: 0.25 },

  // Road segments and pseudo-3D renderer (T-103). First six keys match the
  // original architecture block. The rest are renderer tunables from T-103.
  road: {
    segmentLength: 5,
    drawDistance: 300,
    roadHalfWidth: 7,
    cameraHeight: 4,
    fieldOfView: 100,
    rumbleLength: 3,
    // Lateral meters per segment squared for each unit of curve. Valle curves run -6..6.
    curveScale: 0.11,
    kerbWidthRatio: 0.12, // kerb width outside the asphalt, as a fraction of road half-width
    edgeLineRatio: 0.025, // white edge line width, as a fraction of road half-width
    edgeLineInsetRatio: 0.03, // gap between kerb and edge line, fraction of road half-width
    // Vertical exaggeration of track elevation when drawing. Segment y1 / y2 stay in true meters.
    elevationScale: 2,
    nearPlane: 0.3, // meters; geometry closer than this to the camera is clipped
    hazeAbove: 40, // px of haze band above the horizon, fading to sky
    hazeBelow: 24, // px of haze band below the horizon, fading over the ground
    hazeAlpha: 0.6, // haze opacity at the horizon line
  },

  // Keyboard steering ramp (T-102).
  input: { steerRampSeconds: 0.15, steerReturnSeconds: 0.1 },

  // Player car physics (T-107). Speeds in m/s, accel and brake in m/s^2.
  car: {
    maxSpeed: 95,
    accel: 14,
    brake: 38,
    coastDecel: 6, // m/s^2 when throttle and brake are both released
    offRoadDecel: 30,
    offRoadHold: 3, // seconds throttle stays ignored after the car is back on the road
    offLimit: 4, // seconds off the road before a reset behind the exit
    resetBack: 80, // meters behind the exit z when the off-road limit is reached
    // Half-widths per second at maxSpeed and full steer. 0.7 reaches the edge in about 1.4 s.
    // 2.2 crossed a half-width in under half a second.
    steerRate: 0.7,
    // Push per half-width: holdable while curve * centrifugal * speedRatio <= steerRate.
    centrifugal: 0.37,
    steerSpriteThreshold: 0.3, // |steer| above this uses the turn frame
    // Rear car SVGs: viewBox height 72, ground at y=59. Bottom-centre draw sits this
    // fraction of sprite height too low; T-108 shifts the sprite up by height * ratio.
    groundLineOffsetRatio: 5 / 72,
    // Camera sits this many meters behind the car so the car projects onto the canvas.
    // The segment under the camera is clipped at nearPlane (0.3 m) and falls off the bottom.
    cameraLead: 7.5,
    spriteWidth: 2, // meters, rear-view width used to scale the sprite
    spriteAspect: 120 / 72, // rear viewBox width / height
  },

  // Canvas and sprite raster (T-104, T-108).
  render: {
    width: 960,
    height: 540,
    pixelRatio: 2,
    bucketStep: 8,
    maxCacheEntries: 400,
  },

  // Backdrop art size (T-109). Draw scales this 1504 x 140 strip to the viewport width.
  backdrop: {
    artWidth: 1504,
    artHeight: 140,
  },

  // Gray-box lap timer and speed readout for M1 (T-108).
  hud: {
    pad: 16,
    fontSize: 16,
    lineHeight: 22,
    fontFamily: 'system-ui, sans-serif',
    color: '#E6EFF6',
    shadow: '#0D1117',
  },
};
