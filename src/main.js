// Boot. Placeholder until T-108 wires the game loop.
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

ctx.fillStyle = '#0D1117';
ctx.fillRect(0, 0, canvas.width, canvas.height);
ctx.fillStyle = '#E6EFF6';
ctx.font = '24px system-ui, sans-serif';
ctx.textAlign = 'center';
ctx.textBaseline = 'middle';
ctx.fillText('Lights Out · M1 in progress', canvas.width / 2, canvas.height / 2);
