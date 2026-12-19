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
    pitLane: { light: '#4A4E56', dark: '#464A52' }, // pit lane (T-314), a shade lighter than the track
    pitLine: '#FFFFFF', // pit lane edge and speed-limit lines
    kerb: { light: '#FFFFFF', dark: '#D94545' },
    edgeLine: '#FFFFFF',
  },
  // Side-on trackside solids (T-313): grandstand structure and hoarding boxes. Flat shades, lit from the road side.
  trackside: {
    standBase: '#B9C2CE', // under the crowd texture, and the rake while its texture rasterizes
    standFascia: '#C4CCD7',
    roofShade: 'rgba(20, 26, 34, 0.22)', // upper rake under the roof
    crowdShirts: ['#D64545', '#F2F2F2', '#2F6FE4', '#E8B53A', '#1FA39A', '#E9803A', '#2A3039'],
    crowdHeads: ['#E8C7A6', '#C99A74', '#8A5E3C', '#F0D9C0', '#3A2A20'],
    crowdStep: '#9AA4B2', // concrete step line at the front of each row
    standCap: '#8A94A2', standCapEdge: '#6E7886', // camera-facing end wall and its rake edge
    roofUnder: '#4E5663', roofEdge: '#7D8796', roofTop: '#A3ACB8', post: '#5A6370',
    hoardingBoard: '#0D1117', hoardingCap: '#2A3039', hoardingTop: '#3A424E',
    // Pit wall and garages (T-314). Door frames take the team colours from data/teams.json.
    pitWall: '#C9CDD3', pitWallTop: '#E4E7EB', pitWallCap: '#9EA4AD', pitWallStripe: '#D94545',
    pitFence: 'rgba(40, 46, 56, 0.35)', pitFenceRail: '#5A6370',
    garageWall: '#D5DAE1', garageCap: '#9AA3AF', garageRoof: '#EEF1F4', garageTop: '#B4BCC7',
    garageDoor: '#14181F', garageBand: '#2A3039',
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
