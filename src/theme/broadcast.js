// Broadcast refined colors and fonts. Road colors added in T-103.
// Other tasks extend this object (HUD, fonts, backdrop); keep the `road` keys stable.

export const BROADCAST = {
  road: {
    sky: '#D6E6F2',
    haze: '#E6EFF6',
    // 'light' and 'dark' match Segment.color, alternating every rumbleLength segments.
    grass: { light: '#77A781', dark: '#6E9E79' },
    asphalt: { light: '#42464E', dark: '#3D4149' },
    kerb: { light: '#FFFFFF', dark: '#D94545' },
    edgeLine: '#FFFFFF',
  },
};

export default BROADCAST;
