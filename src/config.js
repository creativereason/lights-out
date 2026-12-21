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
    pitLineRatio: 0.05, // pit lane edge lines, fraction of road half-width (T-314)
    pitLimiterM: 0.6, // length along the road of a pit speed-limit line, meters
    // T-319: segment.gripSpeed blends in over the first and out over the last this many meters of a corner.
    gripBlendM: [10, 10],
    runoffDrawWidth: 2.5, // matches CONFIG.car.wallEdge // half-widths from the centre line to the outer edge of a gravel or asphalt run-off band
  },

  // Keyboard steering ramp (T-102).
  input: { steerRampSeconds: 0.15, steerReturnSeconds: 0.1,
    // Gamepad and wheel (T-201).
    pad: {
        deadzone: 0.08, steerAxis: 0, throttleAxis: 2, brakeAxis: 3, // used when the pad is not 'standard' mapped
        triggerThrottle: 7, triggerBrake: 6, // standard mapping: button.value
        buttons: { aero: 2, boost: 5, pause: 9, confirm: 0, back: 1, controls: 8, up: 12, down: 13, left: 14, right: 15 },
        labels: { aero: 'X', boost: 'RB', pause: 'Start', confirm: 'A', back: 'B', controls: 'Back', throttle: 'RT', brake: 'LT', steer: 'Left stick' },
      },
    touch: { // T-204; rects in 960x540 canvas px
      steerRadius: 70, steerDeadzone: 0.08, tapMaxS: 0.3, tapMaxPx: 16,
      zones: {
        // T-325: boost and aero are taps for the steering thumb, just above its zone. The right thumb has only pedals.
        steer: { x: 0, y: 270, w: 400, h: 270 },
        boost: { x: 16, y: 180, w: 150, h: 78 }, aero: { x: 182, y: 180, w: 150, h: 78 },
        brake: { x: 696, y: 330, w: 118, h: 200 }, throttle: { x: 826, y: 240, w: 126, h: 290 },
        pause: { x: 884, y: 8, w: 68, h: 68 }, // about 48 pt on an iPhone in landscape
      },
      alpha: 0.28, activeAlpha: 0.55, panelAlpha: 0.75, // panelAlpha: dark backing under pause, boost and aero
      // T-205 overlay drawing, canvas px
      radius: 14, labelSize: 14, arrowSize: 22, edgeAlpha: 0.7, pauseBarW: 8, pauseBarH: 26, pauseBarGap: 9,
    },
  },

  // Player car physics (T-107). Speeds in m/s, accel and brake in m/s^2.
  car: {
    maxSpeed: 95,
    accel: 14,
    brake: 38, // m/s^2 full brake at maxSpeed (before drag); scaled down at low speed, see brakeLowFactor
    // Brake strength at speed 0 as a share of `brake`. Strength rises linearly to 1 at maxSpeed
    // to mimic downforce: high-speed stops are strong, low-speed stops stay controllable.
    brakeLowFactor: 0.6,
    coastDecel: 6, // m/s^2 flat rolling decel when throttle and brake are both released
    // Aero drag: decel = dragCoeff * (speed / maxSpeedScale)^2, so it follows the car's own top speed.
    // 0.001 gives 9 m/s^2 at 95 m/s, so lift-off totals 15 m/s^2 there and 6.9 at 30 m/s.
    dragCoeff: 0.001, // m/s^2 per (m/s)^2, at maxSpeedScale 1
    // Share of drag applied while on throttle. 0.4 costs 3.6 m/s^2 of the 14 m/s^2 accel at 95 m/s,
    // so top speed is approached smoothly; maxSpeed still caps it.
    throttleDragShare: 0.4,
    // Surfaces (T-315). x is in road half-widths; kerbEdge..wallEdge is run-off, past wallEdge resets at once.
    kerbEdge: 1.25, wallEdge: 2.5,
    kerbDrag: 3, kerbMaxSpeedScale: 0.92, // m/s^2 extra decel, share of top speed
    grassAccel: 5, grassMaxSpeed: 25, grassOverDecel: 20, grassDecel: 6, // escapable
    gravelDecel: 35, gravelAccel: 1, gravelMaxSpeed: 5, gravelSteerScale: 0.3, // a trap
    gravelStuckSpeed: 3, gravelLimit: 1.5, // seconds stuck below that speed before a reset
    asphaltMaxSpeedScale: 0.85,
    // Pit lane (T-601): on the lane side of a segment with `pit`, the wall limit is the lane's outer edge plus this
    // margin (half-widths). A pit wall contact keeps pitWallSpeedKeep of the speed, at most once per pitWallCooldown s.
    pitWallMargin: 0.15, pitWallSpeedKeep: 0.85, pitWallCooldown: 0.5,
    minSteerSpeedRatio: 0.5, minSteerSpeed: 1, // a slow car off the track can still turn back
    offRoadHold: 1.5, // seconds throttle stays ignored after a reset (not after rejoining)
    offLimit: 4, // seconds on grass before a reset behind the exit
    resetBack: 80, // meters behind the exit z when the off-road limit is reached
    // Half-widths per second at maxSpeed and full steer. 0.7 reaches the edge in about 1.4 s.
    // 2.2 crossed a half-width in under half a second.
    steerRate: 0.7,
    // Push per half-width: holdable while curve * centrifugal * speedRatio <= steerRate.
    centrifugal: 0.37,
    // Corner grip limit (T-319, T-322), same for the player and the AI: segment.gripSpeed * tyre grip * (1 + cornerMargin).
    // cornerMargin is the human's edge over the reference (apex_kmh) line. Throttle cannot push the car past the
    // limit. Carried past it, over = speed / limit - 1 and the car understeers (see car.js): full lock into the corner
    // holds the line up to slideHoldOver over; past that it drifts out at slideGain * steer authority per unit of over
    // beyond it. It scrubs scrubDecel m/s^2 with no drive until it is slideHysteresis + slideRecover * peak over under
    // the limit, and wears its tyres as if lateral load rose by slideWear * over.
    cornerMargin: 0.03, slideHoldOver: 0.07, slideGain: 150, scrubDecel: 15, slideRecover: 2, slideHysteresis: 0.015, slideWear: 10,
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
    touchPixelRatio: 1.5, // coarse pointer (phones and tablets), T-206
    bucketStep: 8,
    maxCacheEntries: 400,
    maxBucket: 512, // T-318: tallest sprite bucket (css px). Taller draws scale this raster up, so a prop passing the camera does not rasterize a huge canvas.
    // T-318 pre-warm: rasters made at load so first sight does not stall. perFrame rasters are started each frame.
    prewarm: {
      perFrame: 2,
      maxPending: 4,
      carFrames: ['car/rear-closed', 'car/rear-open', 'car/rear-turn-right'],
      carHeights: [24, 80], // css px, bucketed to multiples of bucketStep
      props: ['trackside/cypress', 'trackside/umbrella-pine', 'trackside/tyre-wall', 'trackside/marshal-post'],
      propHeights: [8, 96],
    },
  },

  // ?perf=1 debug overlay (T-702).
  perf: { window: 120, x: 8, y: 8, fontSize: 12, lineHeight: 15, color: '#9CFF9C', bg: 'rgba(0, 0, 0, 0.7)', width: 250 },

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
    reactionShowS: 4, // seconds the reaction time stays on screen after lights out
    lightRadius: 14, lightGap: 12, lightTop: 24, // start lights, px
    lightOn: '#E5342D', lightOff: '#2A2F38',
    tableLineHeight: 24, // results table row height, px
  },

  // Lights-out start (T-304).
  start: { lights: 5, lightInterval: 1, holdMin: 0.2, holdMax: 3, jumpThrottle: 0, reactThrottle: 0.5, jumpPenaltyS: 5 },

  // Trackside props (T-301).
  props: {
    seed: 1301, minOffset: 1.3, margin: 0.15,
    // Side-on props (stands, hoardings) are drawn as projected solids beside the road (engine/sideOn.js, T-313).
    // Depth samples are spaced evenly in 1/depth (even on screen), about stripPx apart, between minStrips and maxStrips.
    // nearM: nearest depth drawn, m. maxRasterPx: tallest texture raster.
    // trimSteps: bisection steps that trim the off-screen near end of a prop the camera is passing.
    // texTolPx: change in face height (px) across one texture sub-strip before it is split, for lettering; crowdTolPx
    // the same for the crowd, which hides small errors. maxSplit caps the split per interval. seamPx: triangle overlap.
    sideOn: { stripPx: 12, minStrips: 2, maxStrips: 40, nearM: 0.4, maxRasterPx: 600, seamPx: 0.5, trimSteps: 8,
      texTolPx: 3, crowdTolPx: 12, maxSplit: 32, minTexturePx: 6 }, // minTexturePx: faces smaller than this get a flat fill
    // heightM and widthM are world meters. sideOn sprites use lengthM along the road and depthM across it. hitWidth is in road half-widths, 0 means no hit box.
    sprites: {
      // T-601: sized so the legs stand on the pit wall line (valle pit.wall_offset 1.38 half-widths), clear of the
      // track and the lane. legX: leg centre from the sprite centre, in sprite heights (start-gantry.svg: x 96 of height 74).
      'trackside/start-gantry': { heightM: 7.45, widthM: 21.3, hitWidth: 0, legX: 96 / 74 },
      // stand: fascia height, roof gap above heightM, roof slab thickness, roof overhang past the fascia (m),
      // post spacing and width along the road (m), share of the rake (from the back) in the roof's shade,
      // the sponsor band as [u0, v0, u1, v1] fractions of grandstand.svg (viewBox 172 x 68), and the crowd
      // texture painted on the rake: seat width and row depth along the rake (m), texture px per meter, empty seats.
      'trackside/grandstand': { heightM: 10, widthM: 25, hitWidth: 0, sideOn: true, lengthM: 25, depthM: 6,
        stand: { fasciaM: 1.6, roofGapM: 0.8, roofThickM: 0.45, roofOverhangM: 0.4, postEveryM: 8, postWidthM: 0.35, shadeShare: 0.35,
          fasciaUV: [6 / 172, 54 / 68, 166 / 172, 68 / 68],
          crowd: { seatM: 0.55, rowM: 0.85, pxPerM: 24, emptyShare: 0.08, seed: 313 } } },
      'trackside/board-50': { heightM: 3.5, widthM: 2.2, hitWidth: 0.1 },
      'trackside/board-100': { heightM: 3.5, widthM: 2.2, hitWidth: 0.1 },
      'trackside/board-150': { heightM: 3.5, widthM: 2.2, hitWidth: 0.1 },
      'trackside/tyre-wall': { heightM: 1.4, widthM: 7, hitWidth: 0.5 },
      'trackside/marshal-post': { heightM: 4, widthM: 5, hitWidth: 0.3 },
      // box: the board's bottom and top as fractions of heightM (hoarding.svg board spans y -28..-6 of 29).
      'trackside/hoarding': { heightM: 3, widthM: 12, hitWidth: 0, sideOn: true, lengthM: 12, depthM: 0.5,
        box: { bottom: 6 / 29, top: 28 / 29 } },
      // Pit lane scenery (T-314), drawn by engine/sideOn.js with no sprite file. No sprite hit box: the pit wall hit
      // comes from segment.pit.wallX in game/car.js (T-601).
      // wall: debris fence height above the wall, its top rail, and the coloured stripe at the wall top (m).
      // T-601: 8 x 57.5 m covers the full-width lane (valle 3920 m to 450 m), where segment.pit.wallX blocks crossing.
      'trackside/pit-wall': { heightM: 1.1, widthM: 57.5, hitWidth: 0, sideOn: true, lengthM: 57.5, depthM: 0.4,
        wall: { fenceM: 1.5, railM: 0.08, stripeM: 0.18 } },
      // garage: bay length along the road and the plain wall between doors, door height, frame width,
      // the team colour band [bottom, top] above the doors, and the roof edge (m). One bay per team, cycling.
      'trackside/garage': { heightM: 6, widthM: 60, hitWidth: 0, sideOn: true, lengthM: 60, depthM: 12,
        garage: { bayM: 10, gapM: 1.2, doorM: 4, frameM: 0.4, bandM: [4.7, 5.2], roofM: 0.35 } },
      'trackside/cypress': { heightM: 12, widthM: 4, hitWidth: 0.15 },
      'trackside/umbrella-pine': { heightM: 8, widthM: 5, hitWidth: 0.2 },
    },
  },

  // Opponent driving (T-302).
  ai: {
    // Pace factor per opponent, by opponent index. 1 is the reference driver; skill scales corner
    // speed and the braking plan, not the car (same top speed, aero and battery as the player).
    // T-319: recalibrated for the corner limit; Normal's best laps about 1.3% off a good human, the slowest about 3.7%.
    skills: [1.025, 1.017, 1.009, 1.001, 0.993],
    lookAheadM: 400,
    cornerSkillGain: 0.75, // corner cap = apex * (1 + gain * (skill - 1))
    cornerMax: null, // highest corner factor; null is 1 + car.cornerMargin, the car's own limit (T-319)
    brakeShare: 0.8, brakeShareGain: 5, brakeShareMin: 0.5, // planned share of the real brake curve at skill 1, per skill
    lineInset: 0.45, lineBlendM: 60, // apex x in half-widths, and meters over which the line blends
    brakeLeadS: 0.1, // plan each corner's braking to end this many seconds early, so the brake band's lag stays under the limit (T-319)
    steerGain: 2.5, throttleBand: 0.5, brakeBand: 1.5, // steer per half-width; m/s over target before braking; m/s more to full brake
    overtakeGapM: 45, overtakeShift: 0.5, shiftRate: 0.8, // trigger gap, lateral shift, half-widths per second
    gapMinSpeed: 10, // m/s floor when turning the gap to the car ahead into seconds
    boostAttackM: 150, // boost within battery.overtakeGapS of the car ahead if no corner within this many meters
    defendBoost: true, // an AI car with a car right behind (battery.overtakeGapS) boosts when no corner is near
    boostCharge: 0.3, boostStraightM: 200, // or when charge is at least this and no corner within this many meters
  },
  collisions: {
    carLength: 5, carWidth: 0.3, // meters along z, half-widths across x
    bumpPush: 0.15, rearSpeedFactor: 0.9, // x push per bump, rear car speed cap as a share of front speed
    spinClosingSpeed: 20, spinHold: 2.5, spinSpeedFactor: 0.2, // m/s, seconds, speed share kept on spin
    propSlowFactor: 0.3, propSpinSpeed: 35, propHitCooldown: 1, // speed share kept, m/s, seconds
  },

  // Race session (T-305).
  race: { laps: 3, playerSlot: 3, gridFirstM: 10, gridGapM: 8, gridLateral: 0.35, intervalMinSpeed: 10,
    finishTimeoutS: 30, // seconds after the player finishes before results show, finished or not
    cooldownSkill: 0, // AI pace factor for cars that have finished: 0 brakes to a stop on the line
    nearDepthM: 10, // AI cars closer than this to the camera use the player-lane projection
  },

  // v1 blocks: F1 layer, broadcast HUD, weekend, screens (T-401 to T-703).
  aero: {
    switchSeconds: 0.4, autoCloseBrake: 0.3,
    openAccelScale: 1.1, openMaxSpeedScale: 1.06, openCentrifugalScale: 1.35, openSteerScale: 0.85,
  },
  // Tyre wear (T-601), game/tyres.js. Always on in a race of minLaps or more; off in qualifying.
  tyres: {
    // grip 1 new, gripAtCliff at the cliff, minGrip at wear 1. Corner speed scales with grip, so these are steep on
    // purpose: on 3 laps, worn tyres must cost about what a pit stop does (T-601 sim, see docs/ARCHITECTURE.md).
    cliffWear: 0.7, gripAtCliff: 0.95, minGrip: 0.63,
    cliffShare: 0.6, // with no stop, reference driving reaches the cliff at this share of the race distance
    minLaps: 2, // shorter races: wear off
    lateralGain: 1, brakeGain: 0.5, // extra wear per meter for cornering load (share of the steer limit) and brake
    spinSpeed: 30, spinM: 20, // wheelspin below spinSpeed m/s; a second of full spin wears like spinM meters
    kerbScale: 1.5, offScale: 2, // wear per meter on kerbs and on any run-off
    refLoad: 1.18, // mean load over a clean reference lap (measured), so the rate hits the cliff at cliffShare
    tractionSpeed: 40, // m/s; below it, throttle traction falls toward grip (at a standstill, accel * grip)
    warnShare: 0.85, // HUD: the meter turns warn at this share of cliffWear
  },
  // Pit stop (T-601), game/pit.js and the AI strategy in game/ai.js. Stops are optional: no rule requires one.
  pit: {
    limitKmh: 80, limiterDecel: 40, // lane speed limit between the limiter lines, and how fast it pulls a car down (m/s^2)
    stopS: 2.5, aiStopSpreadS: 0.4, // seconds held at the box; AI stops vary by up to +-aiStopSpreadS (seeded)
    // AI strategy, decided once per lap aiDecideM before pit.entry_m: stop if, at the reference wear rate, the car
    // would run more than its cliffLaps past the tyre cliff before the finish, at least aiPitMinLapsLeft laps remain,
    // and at least pitAt of the race is done. cliffLaps and pitAt are seeded per car from these ranges.
    aiDecideM: 450, aiPitMinLapsLeft: 1, aiCliffLaps: [0.9, 1.5], aiPitAt: [0.2, 0.55], aiCliffLapsSkillGain: 2,
    aiApproachM: 250, // meters before the entry where a pitting AI moves to the pit side of the track
    aiLaneHug: 0.06, // half-widths inside the lane's inner edge the AI aims for after its stop, ready to rejoin
    debugLaneM: 200, // ?pit=1 puts the player here in the lane
    hud: { y: 20, h: 34, size: 18, padX: 16 }, // PIT LIMITER / PIT STOP label, top centre, canvas px
  },
  battery: {
    startCharge: 0.5, harvestPerSecond: 0.25, harvestRefSpeed: 60, drainPerSecond: 0.2, minToBoost: 0.02, lowWarn: 0.15,
    boostAccelScale: 1.5, boostMaxSpeedScale: 1.04,
    overtakeGapS: 1, overtakeAccelScale: 1.8, overtakeMaxSpeedScale: 1.08,
  },
  // T-505: meter draw multipliers moved from hud/meters.js.
  meters: {
    showKeyHint: false, // the full hint line in main.js names these keys (T-404)
    pad: 16, barWidth: 150, barHeight: 10, gap: 8, flashHz: 3, labelSize: 12,
    labelRows: 2, // label row height, in labelSize units
    pillScale: 1.5, // aero pill height and horizontal padding, in labelSize units
    pillInset: 0.75, // aero label inset from the pill's left edge, in labelSize units
    aeroBarScale: 0.5, // aero bar height as a fraction of barHeight
  },
  tower: { x: 16, y: 16, width: 190, rowHeight: 24, rows: 6, nameChars: 3, fontSize: 14 },
  lowerThirds: { showSeconds: 4, fadeSeconds: 0.35, x: 16, bottom: 36, width: 360, height: 56 },
  // T-322 approach brake cue (game/brakeCue.js, hud/brakeCue.js). 'brake' once the next corner is within brakeScale x
  // the full-brake distance plus reactionS of travel; 'late' if full braking now still ends lateOver past its limit
  // (the holdable understeer range, car.slideHoldOver); 'over' when past the limit by more than overMin in it.
  brakeCue: {
    lookAheadM: 400, brakeScale: 1.1, reactionS: 0.6, lateOver: 0.07, overMin: 0.005, gripStep: 0.005,
    warnOnly: false, // T-323: true hides 'info' and 'brake', leaving only the TOO FAST states (Easy)
    // Chip: top centre under the lights and quali banner, clear of the touch zones (T-208). Canvas px.
    hud: { y: 110, w: 250, h: 30, size: 15, smallSize: 12, fadeInS: 0.15, fadeOutS: 0.4, pulseHz: 4 },
    // One-shot beep on entering 'brake'; quiet, muted with the rest of the sound.
    beep: { hz: 1320, seconds: 0.09, gain: 0.08, minGapS: 1.5 },
  },
  // T-322 slide visuals in main.js: sprite shake while sliding (px, Hz; full at fullOver of car.slide, never under
  // minShare of it), and pooled grey smoke puffs at the rear wheels above smokeOver. Smoke sizes, offsets and rise are
  // in player sprite heights (y) and widths (x).
  slideFx: {
    shakePx: 3, shakeHz: 17, fullOver: 0.1, minShare: 0.35,
    smokeOver: 0.05, smokeCount: 28, smokeRate: 40, smokeLifeS: 0.7, smokeSize: [0.12, 0.5], smokeRise: 0.5,
    smokeSpread: 0.5, wheelX: 0.36, smokeAlpha: 0.45, smokeColor: '#C9CACC',
  },
  // T-208: HUD positions on a touch device, clear of the T-204 touch zones (960x540 canvas px). Keyboard and pad keep the blocks above.
  hudTouch: {
    meters: { right: 88, top: 100 }, // meter column right edge sits `right` px in from the canvas edge; top of the aero meter
    readout: { right: 88 }, // speed panel right edge inset, left of the pause button
    tower: { y: 10, rows: 5 }, // five rows end above the boost and aero buttons (y 180)
    lowerThirds: { x: 410, width: 280, bottom: 70 }, // between the steer zone (x 400) and the brake pedal (x 696), above y 470
    qualiSkipText: 'Tap here to skip (no time)',
  },
  lights: { y: 48, radius: 16, gap: 14, panelPad: 12 },
  session: {
    // referenceLapS is the solo lap at skill 1; T-501 calibrates it, T-316 and T-319 recalibrated it.
    referenceLapS: 63.4, paceExponent: 0.7, // fitted to T-319 flying laps (within 0.13 s, skills 0.99 to 1.04)
    aiOffsetsS: [0, 0.12, -0.08, 0.2, 0.05],
    // rollingSpeed is under the T11 corner limit (apex 140 km/h): the run-up starts in T11 (T-319).
    runUpM: 150, rollingSpeed: 38, maxSeconds: 150,
  },
  // T-603: best qualifying lap ghost. version 2 (T-319): laps stored before the corner grip limit are dropped.
  ghost: { hz: 20, alpha: 0.4, storagePrefix: 'lightsout.ghost.', version: 2 },
  finish: { flagS: 2.5, cutS: 4, parcS: 3, brakeInput: 0.3, cutCarFrom: -0.3, cutCarTo: 0.55, carWidthRatio: 0.38 },
  settings: {
    storageKey: 'lights-out.settings.v1',
    laps: { min: 1, max: 5, default: 3 },
    sound: { default: true },
    brakeHints: { default: true }, // T-322 approach brake cue chip and beep
    difficulty: { default: 'normal', scale: { easy: 0.94, normal: 1, hard: 1.02 }, maxSkill: 1.04,
      // T-323: overrides for the player only (the AI keeps the base car). Easy is arcade: corners take about 40% more
      // speed than Normal, the car pulls wide less, a slide sheds speed fast and drifts gently, worn tyres barely
      // matter, and the brake cue shows only when the car is far too fast (warnOnly).
      player: {
        easy: {
          car: { cornerMargin: 0.45, centrifugal: 0.22, slideHoldOver: 0.15, slideGain: 2, scrubDecel: 45, slideRecover: 0, slideWear: 2 },
          tyres: { gripAtCliff: 0.99, minGrip: 0.93 },
          brakeCue: { warnOnly: true, lateOver: 0.3, overMin: 0.15 },
        },
      },
    },
  },
  // T-506: weekend flow in main.js and the speed readout in hud/hud.js.
  readout: { pad: 16, speedSize: 34, unitSize: 13, unitGap: 40, lapSize: 16, panelWidth: 150, panelPad: 10, panelLapRow: 22 },
  weekend: {
    hintSize: 13, hintLeft: 16, hintBottom: 12, hintPadX: 8, hintPadY: 5, // control hint line, px
    qualiBannerY: 20, qualiBannerW: 500, qualiBannerH: 78, qualiTitleSize: 20, qualiTextSize: 15, // qualifying banner, px
    gridTitle: 'Starting grid', gridHint: 'Enter to start the race',
    resultsTitle: 'Results', resultsHint: 'Enter to race again · Backspace for title',
    gridHintTouch: 'Tap to start the race', resultsHintTouch: 'Tap to race again · Back for title',
    touchHintHoldS: 5, touchHintFadeS: 1.5, // T-318: on touch the hint line shows this long into quali/race, then fades out
    hintTouch: 'Drag left to steer · right pedals · tap Boost or Aero', hintTouchSkip: 'Tap to skip',
    debugQualiOffsetS: 0.4, // ?stage=grid gives the player this much over the reference lap
    debugMaxRaceS: 600, // ?stage=finish and later fast-forward at most this long
    debugAfterPhaseS: 1, // ?stage=cut|parc lands this far into that phase
  },
  screens: {
    fadeSeconds: 0.25, titleBlinkHz: 1, menuWidth: 360, menuRowHeight: 40,
    menuPad: 16, menuFontSize: 18, menuTitleSize: 22, hintSize: 13, // menu panel, px
    titleText: 'LIGHTS OUT', subtitleText: 'Valle Grand Prix', titleSize: 72, titleY: 150, titleRuleW: 220, subtitleSize: 20, // px
    titleDimTop: 0.4, titleDimBottom: 0.55, menuTop: 230, pressSize: 18, pressGap: 28,
    cruiseMps: 40, // title backdrop drift speed
    touchBack: { x: 12, y: 12, w: 110, h: 44 }, // T-205 back button on touch, canvas px (settings, results)
    touchBackText: 'Back',
    pauseQuit: { x: 274, y: 492, w: 200, h: 38 }, // T-318 "Quit to title" button under the pause panel, canvas px
    pauseSound: { x: 486, y: 492, w: 200, h: 38 }, // T-324 sound toggle beside it
    pauseKeys: { quit: { keyboard: 'Q', pad: 'Back' }, sound: { keyboard: 'M', pad: 'D-pad ◀ ▶' } }, // key shown on each button
    pauseQuitText: 'Quit to title', pauseSoundText: 'Sound',
    tipStorageKey: 'lights-out.homeTip.v1', // T-325: set once the iPhone Home Screen tip is dismissed
    tapPromptTouch: 'Tap to start', tapPromptPad: 'Press A', tapPromptKeyboard: 'Press Enter',
    settingsHintTouch: 'Tap a row · tap left or right side to change',
    settingsHintPad: 'D-pad to change · B to go back', settingsHintKeyboard: 'Up/Down select · Left/Right change · Backspace back',
    settingsSideRatio: 1 / 3, // a settings row's left and right share that decrease and increase
  },

  // Start-lights sound (T-309). Web Audio synth, no files. Peak gain is volume.
  audio: {
    volume: 0.25, muted: false,
    attackSeconds: 0.005, // envelope attack for every cue
    beepHz: 880, beepSeconds: 0.12, // one per light coming on (square wave)
    goHz: 440, goSeconds: 0.5, // lights out (sine, lower and longer than a beep)
    jumpHz: 110, jumpSeconds: 0.35, // jump start buzz (sawtooth)
    // Collision cues (T-309). Filtered noise bursts. Gains multiply volume.
    bumpSeconds: 0.1, bumpCutoffHz: 900, bumpGain: 0.6, // car-to-car thud
    spinSeconds: 0.5, spinCutoffHz: 400, spinGain: 1, // heavier crunch when a car spins
    propSeconds: 0.08, propCutoffHz: 2500, propGain: 0.7, // sharp knock on a prop hit
    impactMinGapSeconds: 0.12, // min gap per cue kind, so repeated contact does not spam
    // Sound bed (T-602): engine, wind, crowd. Gains multiply `volume`.
    engine: {
      gears: 7, idleHz: 90, topHz: 600,
      gearLowFrac: 0.45, // pitch right after a shift, as a share of the gear's range
      gearScaleMin: 0.6, // first gear tops out at this share of the top pitch; the last gear at 1
      subRatio: 0.502, // detuned square oscillator, as a ratio of the saw pitch
      sawGain: 0.5, squareGain: 0.35, boostEdgeGain: 0.2, // boost adds to the square
      cutoffMinHz: 500, cutoffMaxHz: 2600, boostCutoffMul: 1.35, // low-pass opens with throttle
      gain: 0.45, coastGain: 0.5, // coast = no throttle, as a share of `gain`
    },
    wind: { gain: 0.35, openGain: 0.1, cutoffMinHz: 300, cutoffMaxHz: 3500, q: 0.7 }, // rises with (speed/max)^2
    crowd: {
      gain: 0.55, bandHz: 900, q: 0.8, // T-321: louder bed
      nearM: 60, midM: 210, farM: 400, midLevel: 0.25, nearPower: 1.5, farPower: 2, // full inside nearM, silent past farM, steep rise over the last 150 m (midM to nearM)
      swellSeconds: 2.5, swellMin: 0.55, // new random swell target every swellSeconds, from swellMin to 1
    },
    // T-321 crowd life: cheers, air horns and claps over the bed, plus event cheers and the end-of-race celebration.
    // One persistent graph, per-frame envelopes in JS: no node is created per burst. Not listened to yet: tune by ear.
    crowdLife: {
      gain: 0.7, // master for the layer, multiplies `volume`
      fadeSeconds: 0.25, paramSeconds: 0.05,
      pan: 0.8, // stand side -> -1..1, scaled by the crowd level
      // Random swells: band-passed noise through two formants that glide (vowel-like "aah" to "ooh").
      cheerMinGapS: 2.5, cheerMaxGapS: 7, // gap between swells at level 1 and level 0.3; scaled by 1/level
      cheerMinS: 0.6, cheerMaxS: 1.5, cheerGain: 0.8,
      formant1Hz: [600, 880], formant2Hz: [1100, 1700], formantQ: 4.5, // glide from the first to the second value over a swell
      attackFrac: 0.3, // share of a swell spent rising
      // Air horns: two detuned saws, occasional, more with the crowd level.
      hornHz: 466, hornDetune: 1.012, hornGain: 0.16, hornMinS: 0.35, hornMaxS: 0.9, hornPerMinute: 5, hornCutoffHz: 1800,
      // Claps: short noise ticks, a few seconds at a time.
      clapHz: [2, 3], clapBurstS: [2, 4.5], clapRestS: [3, 8], clapGain: 0.5, clapBandHz: [1400, 3000], clapDecay: 0.025,
      levelMin: 0.12, // below this crowd level the life layer stays quiet
      eventMinGapS: 0.5, // min gap between event cheers
      // Event cheers: strength 0..1 multiplies cheerGain; longer for bigger ones.
      events: { go: { strength: 0.9, seconds: 1.6 }, overtake: { strength: 0.8, seconds: 1.3 }, finish: { strength: 1, seconds: 2.2 } },
      overtakeCrowdMin: 0.3, // overtake cheers only near a stand
      // After the flag. roar = sustained noise level, claps per second, life = how busy the swells and horns are (0..1).
      celebrations: {
        roar: { roar: 0.75, clapHz: 9, life: 1, horns: true },
        applause: { roar: 0.3, clapHz: 8, life: 0.7, horns: false },
        polite: { roar: 0.1, clapHz: 6, life: 0.35, horns: false },
      },
    },
    // T-321 victory music. Original tune (src/audio/music.js). Gains multiply `volume`.
    music: {
      gain: 0.5, fadeSeconds: 0.25, stopFadeSeconds: 1.2, lookaheadS: 0.1,
      leadGain: 0.34, leadDetune: 1.004, bassGain: 0.5, kickGain: 0.7, snareGain: 0.4, hatGain: 0.12,
      leadCutoffHz: 3600, bassCutoffHz: 700, drumLowCutHz: 1400, hatHz: 7000,
      podiumGain: 0.6, // P2 and P3 fanfare, quieter than a win
      loopLead: 0.04, // seconds after the fanfare ends before the loop starts (a breath)
    },
    // T-320 sound variation. Everything below multiplies or adds to the T-602 bed. Not listened to yet: tune by ear.
    engineLife: {
      wobblePct: 0.015, wobbleSeconds: 1.6, wobbleSmooth: 0.7, // slow random pitch drift, +-1.5%, new target every ~1.6 s
      loadThrottlePct: 0.012, loadSteerPct: -0.006, // pitch reacts to a throttle change (vs its smoothed value) and to steering
      loadSmooth: 0.35, // seconds for the smoothed throttle
      whineRatio: 2.0, whineGain: 0.1, whineStart: 0.8, boostWhineGain: 0.08, boostWhineRatio: 1.06, // sine harmonic, fades in over speed/max from whineStart to 1
      openThinCutoffMul: 0.82, // wing open at top speed: low-pass closes to this share
      gustGain: 0.35, gustCutoff: 0.25, gustSeconds: 2.2, gustSmooth: 0.9, // wind gain +-35% and cutoff +-25% at top speed
      crestPitch: 0.025, crestWind: 0.4, // over a crest: engine pitch up 2.5%, wind +40% at crest = 1
      echoMs: 75, echoFeedback: 0.22, echoGain: 0.35, // stands slapback, scaled by crowd above echoCrowdMin
      echoCrowdMin: 0.5,
    },
    road: {
      gain: 0.5, // master for the road layer, multiplies `volume`
      fadeSeconds: 0.2, paramSeconds: 0.05,
      // Rumble by surface: noise level (x speed/max), low-pass Hz, and how much it jitters.
      surfaces: {
        track: { gain: 0.1, cutoffHz: 260, jitter: 0 },
        kerb: { gain: 0.22, cutoffHz: 900, jitter: 0, buzz: 0.5 }, // buzz = square gain at speed/stripeM Hz
        asphalt: { gain: 0.3, cutoffHz: 1800, jitter: 0.1 }, // run-off and pit lane: rougher
        grass: { gain: 0.38, cutoffHz: 160, jitter: 0.6, jitterSeconds: 0.14 }, // dull, random bumps
        gravel: { gain: 0.5, cutoffHz: 3200, jitter: 1, crunch: true }, // per-frame random bursts
      },
      stripeM: 2, // kerb stripe length: buzz rate = speed / stripeM
      buzzMaxHz: 90, buzzCutoffHz: 500,
      seamEveryM: 12, seamMaxHz: 10, seamGain: 0.5, seamCutoffHz: 140, seamDecay: 0.035, // tar seams on `track`
      crestLiftRef: 30, // vertical accel (m/s^2) that counts as crest = 1
      thumpAt: -0.35, thumpGain: 0.9, thumpCutoffHz: 110, thumpDecay: 0.09, thumpGapSeconds: 0.45, // landing on a compression
      speedMin: 5, // below this the road layer is silent
    },
    doppler: {
      rangeM: 60, gain: 0.22, soundSpeed: 500, ratioMin: 0.8, ratioMax: 1.25, // c/(c - closing), clamped
      cutoffHz: 1300, pan: 0.8, fadeSeconds: 0.12, paramSeconds: 0.08, // pan = x offset (road units) to -1..1
    },
    // T-322 tyre squeal (audio/squealSound.js): level 0 at startOver (car.slide), 1 at fullOver. Two detuned saws through
    // a band-pass, pitch rising from baseHz by pitchRise at full level, wobbling by wobble; band-passed hiss on top.
    // On the kerb a slide adds a low scrub. All multiply `volume`.
    squeal: {
      gain: 0.55, startOver: 0.01, fullOver: 0.15, minSpeed: 8,
      baseHz: 820, pitchRise: 0.45, detune: 1.012, wobble: 0.04, wobbleSeconds: 0.07, q: 6,
      hissGain: 0.5, hissHz: 2600, hissQ: 2, scrubGain: 0.7, scrubHz: 520,
      attackSeconds: 0.03, releaseSeconds: 0.12,
    },
    duck: 0.5, // engine and wind level while the start lights are showing
    paramSeconds: 0.06, fadeSeconds: 0.2, // setTargetAtTime time constants: per-frame params, pause fade
  },

  // T-505: starting grid and results cards (ui/cards.js). Was a LAYOUT const in that file.
  cards: {
    dimAlpha: 0.55,
    panelWidthRatio: 0.72,
    panelMaxWidth: 760,
    titleSize: 26,
    rowHeight: 44,       // px, one grid cell or one results row
    rowGap: 8,           // px between rows
    barWidth: 6,         // px, team colour bar
    pad: 16,             // px, inner padding of the panel
    fontSize: 16,
    hintSize: 14,
    staggerRatio: 0.5,   // odd slots (0-based) lowered by this fraction of a row
    dnfText: 'DNF',
    noTimeText: '--:--.---',
  },

  // T-505: controls screen (ui/controls.js).
  controls: {
    titleScale: 1.5,       // title size as a multiple of hud.fontSize
    keyColumnRatio: 0.4,   // key column x, as a fraction of the panel width
    headerRows: 3,         // rows of chrome besides the action rows: title, column headers, hint
  },

  // T-505: finish scene drawing (ui/finishScene.js). Layout as fractions of the viewport unless noted.
  finishScene: {
    flagCell: 28,           // px, one chequer square
    flagBandDiv: 3,         // flag band height = viewport height / flagBandDiv
    flagSweepShare: 0.25,   // share of the phase the flag takes to slide in
    flagWaves: 6,           // wave cycles over the whole phase
    flagWaveFreq: 0.35,     // wave phase step per column
    flagWaveAmp: 0.45,      // wave height, in cells
    flagShade: 0.12,        // max alpha of the wave shading
    flagLabelSize: 18,      // px, FINISH label
    flagLabelPadX: 24,      // px, label box padding, both sides together
    flagLabelTop: 10,       // px, label box top below the band
    flagLabelH: 30,         // px, label box height
    flagLabelTextX: 2,      // px, optical nudge for the centred label
    flagLabelTextY: 16,     // px, label baseline below the label box top
    groundRatio: 0.72,      // y of the horizon ground line
    hazeRatio: 0.12,        // haze band height
    grassRatio: 0.06,       // grass strip height
    carLineRatio: 0.1,      // car ground line, below the asphalt top
    edgeLineH: 3,          // px, road edge line
    parcFadeShare: 0.2,     // share of the phase the PARC FERME panel takes to fade in
    parcWidthRatio: 0.4,
    parcMaxWidth: 380,      // px
    parcH: 150,             // px
    parcXRatio: 0.04,
    parcYRatio: 0.1,
    parcAccentW: 5,         // px, accent bar on the left edge
    parcPadX: 22,           // px, text inset from the panel's left edge
    parcPadRight: 18,       // px, time inset from the panel's right edge
    parcLabelSize: 15,      // px, PARC FERME label
    parcLabelY: 32,         // px, baseline of the label
    parcPosSize: 56,        // px, position (P1)
    parcPosY: 90,           // px, baseline of the position
    parcNameSize: 20,       // px, driver name
    parcTimeSize: 18,       // px, time
    parcNameY: 120,         // px, baseline of the name and time
  },
};
