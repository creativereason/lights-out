// Broadcast refined colors and fonts. Road colors added in T-103.
// Other tasks extend this object (HUD, fonts, backdrop); keep the `road` keys stable.

export const BROADCAST = {
  road: {
    sky: '#D6E6F2',
    haze: '#E6EFF6',
    // 'light' and 'dark' match Segment.color, alternating every rumbleLength segments.
    grass: { light: '#77A781', dark: '#6E9E79' },
    gravel: { light: '#D8C48F', dark: '#CDB87F' }, // run-off traps (T-315)
    runoff: { light: '#383C44', dark: '#33373F' }, // asphalt run-off, darker than the road
    asphalt: { light: '#42464E', dark: '#3D4149' },
    kerb: { light: '#FFFFFF', dark: '#D94545' },
    edgeLine: '#FFFFFF',
  },
  // Broadcast HUD panels and type (T-502, T-505).
  hud: {
    panel: 'rgba(13, 17, 23, 0.78)', panelEdge: '#2A3340', text: '#E6EFF6', textDim: '#9AA8B6',
    accent: '#1FA39A', warn: '#E9803A', boost: '#E8B53A', danger: '#D94545', player: '#E8B53A',
    fontFamily: 'system-ui, sans-serif', numberFamily: 'ui-monospace, Menlo, Consolas, monospace',
    // T-505: keys for colors that were hard-coded in hud and ui modules.
    lightOff: 'rgba(255, 255, 255, 0.08)', // unlit start light
    flagDark: '#0D1117', flagLight: '#FFFFFF', // chequered flag squares
    fallbackTeam: '#9AA8B6', // team colour when a team has no livery (hud/format.js)
  },
};
