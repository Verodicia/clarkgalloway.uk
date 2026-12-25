// 60fps HTML5 Canvas "Say What You See!" Visual Rebus Engine
// Logical resolution: 960x540 (16:9). Works in browsers and headless Node mock tests.

export const STAGE_W = 960;
export const STAGE_H = 540;

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeOut = (t) => 1 - Math.pow(1 - clamp01(t), 3);
const easeOutBack = (t) => {
  const x = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};
const seg = (p, a, b) => clamp01((p - a) / Math.max(0.0001, b - a));

// =========================================================================
// Backdrops & Primitive Helpers
// =========================================================================

const BACKDROPS = {
  studio: ['#142052', '#263f8c', '#0d1433'],
  sky: ['#3ca7ff', '#8ad6ff', '#d8f4ff'],
  night: ['#090f2e', '#17255c', '#2b1b5a'],
  sunset: ['#ff7e5f', '#feb47b', '#ffe0a3'],
  grass: ['#4dbbff', '#9be2ff', '#48a84a'],
  space: ['#050819', '#14133d', '#2b1055'],
  ocean: ['#3cb4ff', '#8ee3ff', '#0b4f8c'],
  warm: ['#ffcf6b', '#ff944d', '#b83b3b'],
  mint: ['#1e9e89', '#4fd1a5', '#0e4d46'],
  room: ['#f5e0c2', '#e8c499', '#8c5d3a'],
  christmas: ['#071936', '#0f382e', '#dceeff'],
  hearth: ['#3d1018', '#6e1d27', '#2e160c'],
};

export function drawStageBackdrop(ctx, theme = 'studio', t = 0) {
  const pal = BACKDROPS[theme] || BACKDROPS.studio;
  const grad = ctx.createLinearGradient(0, 0, 0, STAGE_H);
  grad.addColorStop(0, pal[0]);
  grad.addColorStop(0.62, pal[1]);
  grad.addColorStop(1, pal[2]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);

  // Subtle studio radial glow
  ctx.save();
  const rg = ctx.createRadialGradient(STAGE_W / 2, STAGE_H * 0.45, 40, STAGE_W / 2, STAGE_H * 0.45, 520);
  rg.addColorStop(0, 'rgba(255,255,255,0.14)');
  rg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);

  if (theme === 'studio' || theme === 'warm' || theme === 'mint') {
    // Rotating light beams for classic gameshow polish
    ctx.translate(STAGE_W / 2, STAGE_H / 2);
    ctx.rotate(t * 0.08);
    ctx.fillStyle = 'rgba(255,255,255,0.045)';
    for (let i = 0; i < 12; i++) {
      ctx.rotate((Math.PI * 2) / 12);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-42, -620);
      ctx.lineTo(42, -620);
      ctx.closePath();
      ctx.fill();
    }
  } else if (theme === 'night' || theme === 'space') {
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 42; i++) {
      const sx = ((i * 197 + 43) % STAGE_W);
      const sy = ((i * 113 + 29) % (STAGE_H * 0.85));
      const twinkle = 0.45 + 0.55 * Math.sin(t * 2.2 + i * 1.3);
      ctx.globalAlpha = twinkle * 0.85;
      ctx.beginPath();
      ctx.arc(sx, sy, (i % 3 === 0 ? 2.6 : 1.5), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (theme === 'grass') {
    ctx.fillStyle = '#3da34d';
    ctx.fillRect(0, STAGE_H * 0.68, STAGE_W, STAGE_H * 0.32);
    ctx.fillStyle = '#53bd62';
    ctx.beginPath();
    ctx.ellipse(240, STAGE_H * 0.72, 340, 48, 0, 0, Math.PI * 2);
    ctx.ellipse(760, STAGE_H * 0.73, 340, 56, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (theme === 'ocean') {
    ctx.fillStyle = '#0e6fb3';
    ctx.fillRect(0, STAGE_H * 0.44, STAGE_W, STAGE_H * 0.56);
    ctx.fillStyle = '#083a68';
    ctx.fillRect(0, STAGE_H * 0.74, STAGE_W, STAGE_H * 0.26);
  } else if (theme === 'christmas') {
    // Twinkling stars & rolling snow hills
    ctx.fillStyle = '#e8f5ff';
    ctx.beginPath();
    ctx.moveTo(0, STAGE_H);
    ctx.lineTo(0, STAGE_H * 0.74);
    ctx.quadraticCurveTo(240, STAGE_H * 0.63, 490, STAGE_H * 0.73);
    ctx.quadraticCurveTo(750, STAGE_H * 0.82, STAGE_W, STAGE_H * 0.69);
    ctx.lineTo(STAGE_W, STAGE_H);
    ctx.closePath();
    ctx.fill();
    // Fairy lights draped along top
    const lightCols = ['#ff3b5c', '#ffd94d', '#2ee57d', '#38e2ff'];
    ctx.strokeStyle = '#0b1e16';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 26);
    ctx.quadraticCurveTo(STAGE_W * 0.25, 58, STAGE_W * 0.5, 28);
    ctx.quadraticCurveTo(STAGE_W * 0.75, 58, STAGE_W, 24);
    ctx.stroke();
    for (let i = 0; i < 16; i++) {
      const lx = 30 + i * 60;
      const ly = 30 + Math.sin((i / 15) * Math.PI * 2) * 14 + (i % 2 === 0 ? 4 : -2);
      ctx.fillStyle = lightCols[i % lightCols.length];
      ctx.globalAlpha = 0.65 + 0.35 * Math.sin(t * 4.5 + i);
      ctx.beginPath();
      ctx.arc(lx, Math.max(16, ly), 6.5, 0, Math.PI * 2);
      ctx.fill();
    }
    // Falling snow particles
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 36; i++) {
      const sx = ((i * 127 + Math.sin(t * 0.8 + i) * 28) % STAGE_W + STAGE_W) % STAGE_W;
      const sy = ((i * 97 + t * (48 + (i % 4) * 14)) % STAGE_H);
      ctx.globalAlpha = 0.45 + (i % 3) * 0.18;
      ctx.beginPath();
      ctx.arc(sx, sy, 2 + (i % 3), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (theme === 'hearth') {
    // Cozy wood floor
    ctx.fillStyle = '#3b1e0f';
    ctx.fillRect(0, STAGE_H * 0.72, STAGE_W, STAGE_H * 0.28);
    // Golden garland along top
    ctx.strokeStyle = '#1d4d2f';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(0, 22);
    ctx.quadraticCurveTo(STAGE_W * 0.25, 52, STAGE_W * 0.5, 22);
    ctx.quadraticCurveTo(STAGE_W * 0.75, 52, STAGE_W, 22);
    ctx.stroke();
    for (let i = 0; i < 14; i++) {
      const gx = 36 + i * 68;
      const gy = 28 + Math.abs(Math.sin((i / 13) * Math.PI * 2)) * 12;
      ctx.fillStyle = i % 2 === 0 ? '#ffd94d' : '#ff4d6d';
      ctx.globalAlpha = 0.7 + 0.3 * Math.sin(t * 4 + i * 1.1);
      ctx.beginPath();
      ctx.arc(gx, gy, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

export function draw3DBlockText(ctx, text, x, y, opts = {}) {
  const {
    size = 86,
    color = '#ffd94d',
    depthColor = '#7d4400',
    strokeColor = '#211100',
    depth = 7,
    align = 'center',
    fontWeight = '900',
    rotation = 0,
    scale = 1,
    alpha = 1,
  } = opts;
  ctx.save();
  ctx.globalAlpha *= clamp01(alpha);
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.scale(scale, scale);
  ctx.font = `${fontWeight} ${size}px "Fredoka", "Outfit", "Arial Rounded MT Bold", "Arial Black", sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';

  for (let i = depth; i > 0; i--) {
    ctx.fillStyle = depthColor;
    ctx.fillText(text, i, i);
  }
  ctx.lineWidth = Math.max(4, size * 0.085);
  ctx.strokeStyle = strokeColor;
  ctx.lineJoin = 'round';
  ctx.strokeText(text, 0, 0);
  ctx.fillStyle = color;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

const emojiSpriteCache = new Map();

function getEmojiSprite(emoji) {
  if (emojiSpriteCache.has(emoji)) return emojiSpriteCache.get(emoji);
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 160;
  const g = c.getContext('2d');
  g.font = '100px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(emoji, 80, 82);
  emojiSpriteCache.set(emoji, c);
  return c;
}

function drawEmoji(ctx, emoji, x, y, size = 90, opts = {}) {
  if (!emoji) return;
  const { rotation = 0, scale = 1, scaleX = 1, scaleY = 1, alpha = 1 } = opts;
  ctx.save();
  ctx.globalAlpha *= clamp01(alpha);
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.scale(scale * scaleX, scale * scaleY);
  if (typeof document !== 'undefined') {
    // Rasterize once at 100px so Safari/WebKit never drops oversized >160px emoji glyphs
    const sprite = getEmojiSprite(emoji);
    const box = size * 1.6;
    ctx.drawImage(sprite, -box / 2, -box / 2, box, box);
  } else {
    ctx.font = `${size}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(emoji, 0, 0);
  }
  ctx.restore();
}

function drawRoundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCloud(ctx, x, y, scale = 1, color = '#ffffff', dark = false) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = dark ? '#5b667d' : color;
  ctx.beginPath();
  ctx.arc(-44, 8, 32, 0, Math.PI * 2);
  ctx.arc(-12, -16, 42, 0, Math.PI * 2);
  ctx.arc(30, -8, 36, 0, Math.PI * 2);
  ctx.arc(54, 14, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(-52, 8, 108, 30);
  ctx.restore();
}

function drawTree(ctx, x, y, scale = 1, foliage = '#2e9c46') {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = '#6f4522';
  ctx.fillRect(-20, 0, 40, 140);
  ctx.fillStyle = foliage;
  ctx.beginPath();
  ctx.arc(0, -45, 76, 0, Math.PI * 2);
  ctx.arc(-52, -8, 52, 0, Math.PI * 2);
  ctx.arc(52, -8, 52, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.beginPath();
  ctx.arc(-20, -68, 36, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawMoon(ctx, x, y, r = 90, color = '#ffe57a', smiling = true) {
  ctx.save();
  ctx.translate(x, y);
  const glow = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 1.45);
  glow.addColorStop(0, color === '#2986ff' ? 'rgba(60,150,255,0.45)' : 'rgba(255,235,120,0.45)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.45, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  ctx.beginPath();
  ctx.arc(-r * 0.35, -r * 0.25, r * 0.16, 0, Math.PI * 2);
  ctx.arc(r * 0.38, r * 0.22, r * 0.12, 0, Math.PI * 2);
  ctx.arc(-r * 0.2, r * 0.42, r * 0.1, 0, Math.PI * 2);
  ctx.fill();

  if (smiling) {
    ctx.fillStyle = '#222';
    ctx.beginPath();
    ctx.arc(-r * 0.22, -r * 0.1, r * 0.08, 0, Math.PI * 2);
    ctx.arc(r * 0.22, -r * 0.1, r * 0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#222';
    ctx.lineWidth = Math.max(3, r * 0.06);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, r * 0.06, r * 0.3, 0.2, Math.PI - 0.2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawIceBlock(ctx, x, y, w, h, alpha = 0.84) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  const g = ctx.createLinearGradient(x - w / 2, y - h / 2, x + w / 2, y + h / 2);
  g.addColorStop(0, '#d8f6ff');
  g.addColorStop(0.5, '#79d0ff');
  g.addColorStop(1, '#3196e0');
  drawRoundRect(ctx, x - w / 2, y - h / 2, w, h, 14);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#e7faff';
  ctx.stroke();

  // Diagonal ice glints
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(x - w * 0.32, y - h * 0.3);
  ctx.lineTo(x + w * 0.08, y + h * 0.32);
  ctx.moveTo(x - w * 0.06, y - h * 0.34);
  ctx.lineTo(x + w * 0.26, y + h * 0.18);
  ctx.stroke();
  ctx.restore();
}

function drawFlame(ctx, x, y, scale = 1, t = 0) {
  const flick = Math.sin(t * 14) * 5;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = '#ff4b1f';
  ctx.beginPath();
  ctx.moveTo(0, -48 + flick);
  ctx.quadraticCurveTo(32, -8, 18, 22);
  ctx.arc(0, 20, 18, 0, Math.PI);
  ctx.quadraticCurveTo(-32, -8, 0, -48 + flick);
  ctx.fill();
  ctx.fillStyle = '#ffd54f';
  ctx.beginPath();
  ctx.moveTo(0, -24 + flick * 0.5);
  ctx.quadraticCurveTo(16, 0, 8, 18);
  ctx.arc(0, 16, 9, 0, Math.PI);
  ctx.quadraticCurveTo(-16, 0, 0, -24 + flick * 0.5);
  ctx.fill();
  ctx.restore();
}

function drawWaterWaves(ctx, y, t = 0, color = '#1e90ff') {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, STAGE_H);
  for (let x = 0; x <= STAGE_W; x += 24) {
    ctx.lineTo(x, y + Math.sin(x * 0.025 + t * 2.8) * 10);
  }
  ctx.lineTo(STAGE_W, STAGE_H);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let x = 0; x <= STAGE_W; x += 24) {
    const wy = y + Math.sin(x * 0.025 + t * 2.8) * 10;
    if (x === 0) ctx.moveTo(x, wy);
    else ctx.lineTo(x, wy);
  }
  ctx.stroke();
  ctx.restore();
}

function drawArrow(ctx, x1, y1, x2, y2, color = '#ffdd3c', width = 12) {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2 - Math.cos(angle) * 20, y2 - Math.sin(angle) * 20);
  ctx.stroke();
  ctx.translate(x2, y2);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(8, 0);
  ctx.lineTo(-26, -18);
  ctx.lineTo(-26, 18);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawHeart(ctx, x, y, size = 70, fill = '#ff416c', stroke = '#4d0016') {
  ctx.save();
  ctx.translate(x, y);
  const s = size / 60;
  ctx.scale(s, s);
  ctx.beginPath();
  ctx.moveTo(0, 42);
  ctx.bezierCurveTo(-55, 8, -62, -46, 0, -24);
  ctx.bezierCurveTo(62, -46, 55, 8, 0, 42);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = stroke;
  ctx.stroke();
  ctx.restore();
}

function drawClock(ctx, x, y, r = 70, t = 0) {
  ctx.save();
  ctx.translate(x, y);
  // Bells
  ctx.fillStyle = '#f5b72f';
  ctx.beginPath();
  ctx.arc(-r * 0.72, -r * 0.78, r * 0.28, 0, Math.PI * 2);
  ctx.arc(r * 0.72, -r * 0.78, r * 0.28, 0, Math.PI * 2);
  ctx.fill();
  // Body
  ctx.fillStyle = '#e63946';
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff9ec';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.86, 0, Math.PI * 2);
  ctx.fill();
  // Ticks
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 4;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.68, Math.sin(a) * r * 0.68);
    ctx.lineTo(Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8);
    ctx.stroke();
  }
  // Hands
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(Math.cos(t * 0.8 - Math.PI / 2) * r * 0.48, Math.sin(t * 0.8 - Math.PI / 2) * r * 0.48);
  ctx.stroke();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#e63946';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(Math.cos(t * 6 - Math.PI / 2) * r * 0.66, Math.sin(t * 6 - Math.PI / 2) * r * 0.66);
  ctx.stroke();
  ctx.restore();
}

function drawRedProhibition(ctx, x, y, r = 130, alpha = 0.92) {
  ctx.save();
  ctx.globalAlpha *= clamp01(alpha);
  ctx.translate(x, y);
  ctx.strokeStyle = '#ff2a3c';
  ctx.lineWidth = Math.max(12, r * 0.14);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-r * 0.72, -r * 0.72);
  ctx.lineTo(r * 0.72, r * 0.72);
  ctx.stroke();
  ctx.restore();
}

function drawSignpost(ctx, x, y, text, bg = '#fff7df', border = '#69401a') {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = border;
  ctx.fillRect(-7, 0, 14, 70);
  drawRoundRect(ctx, -78, -42, 156, 52, 10);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = border;
  ctx.stroke();
  ctx.font = '900 22px "Fredoka", "Arial Black", sans-serif';
  ctx.fillStyle = '#222';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, -16);
  ctx.restore();
}

// =========================================================================
// Chippy — Golden Robot Mascot (inspired by classic Mr. Chips)
// =========================================================================

export function drawChippy(ctx, x, y, opts = {}) {
  const {
    scale = 1,
    mood = 'happy', // 'happy' | 'thinking' | 'shocked' | 'sleeping' | 'cheering'
    t = 0,
    armWave = 0,
    helmet = false,
    scarf = false,
    santaHat = false,
    xray = false,
    rotation = 0,
    alpha = 1,
    walk = 0,
  } = opts;

  ctx.save();
  ctx.globalAlpha *= clamp01(alpha);
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.scale(scale, scale);

  const bob = Math.sin(t * 4) * 3;
  ctx.translate(0, bob);

  const goldGrad = ctx.createLinearGradient(-45, -60, 45, 70);
  goldGrad.addColorStop(0, '#fff29c');
  goldGrad.addColorStop(0.4, '#ffc837');
  goldGrad.addColorStop(1, '#c97e00');

  // Legs
  const lSwing = Math.sin(walk * 8) * 14;
  ctx.strokeStyle = '#6e4500';
  ctx.lineWidth = 12;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-20, 46);
  ctx.lineTo(-24 - lSwing, 86);
  ctx.moveTo(20, 46);
  ctx.lineTo(24 + lSwing, 86);
  ctx.stroke();

  // Shoes
  ctx.fillStyle = '#d93829';
  ctx.beginPath();
  ctx.ellipse(-26 - lSwing, 92, 18, 9, 0, 0, Math.PI * 2);
  ctx.ellipse(26 + lSwing, 92, 18, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  // Arms
  const waveL = mood === 'cheering' ? -1.1 + Math.sin(t * 10) * 0.25 : armWave * -0.9;
  const waveR = mood === 'cheering' ? 1.1 - Math.sin(t * 10) * 0.25 : armWave * 0.9;
  ctx.strokeStyle = '#a86900';
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.moveTo(-40, 2);
  ctx.lineTo(-68, 22 + waveL * 38);
  ctx.moveTo(40, 2);
  ctx.lineTo(68, 22 - waveR * 38);
  ctx.stroke();
  // Gloves
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(-70, 24 + waveL * 38, 11, 0, Math.PI * 2);
  ctx.arc(70, 24 - waveR * 38, 11, 0, Math.PI * 2);
  ctx.fill();

  // Body
  drawRoundRect(ctx, -40, -14, 80, 68, 18);
  ctx.fillStyle = goldGrad;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#6e4500';
  ctx.stroke();

  // Belly window / X-ray
  drawRoundRect(ctx, -24, 0, 48, 38, 10);
  ctx.fillStyle = xray ? '#0a2f4f' : '#263a6e';
  ctx.fill();
  ctx.strokeStyle = '#ffe58a';
  ctx.lineWidth = 3;
  ctx.stroke();
  if (!xray) {
    ctx.fillStyle = '#ff5277';
    ctx.beginPath();
    ctx.arc(-10, 19, 6, 0, Math.PI * 2);
    ctx.fillStyle = '#47f0ff';
    ctx.fill();
    ctx.fillStyle = '#ffd93d';
    ctx.beginPath();
    ctx.arc(8, 19, 6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Optional Scarf
  if (scarf) {
    ctx.fillStyle = '#e63946';
    drawRoundRect(ctx, -38, -22, 76, 16, 8);
    ctx.fill();
    drawRoundRect(ctx, 12, -16, 18, 42, 6);
    ctx.fill();
  }

  // Antenna
  ctx.strokeStyle = '#8c5800';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(0, -84);
  ctx.lineTo(0, -110);
  ctx.stroke();
  ctx.fillStyle = mood === 'shocked' ? '#ff3838' : '#3bf3ff';
  ctx.beginPath();
  ctx.arc(0, -116, 9 + Math.sin(t * 7) * 1.5, 0, Math.PI * 2);
  ctx.fill();

  // Head
  drawRoundRect(ctx, -46, -86, 92, 68, 22);
  ctx.fillStyle = goldGrad;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#6e4500';
  ctx.stroke();

  // Visor Screen
  drawRoundRect(ctx, -35, -75, 70, 46, 12);
  ctx.fillStyle = '#0e1938';
  ctx.fill();

  // Eyes & Mouth by mood
  ctx.strokeStyle = '#53f3ff';
  ctx.fillStyle = '#53f3ff';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  if (mood === 'sleeping') {
    ctx.beginPath();
    ctx.moveTo(-22, -55);
    ctx.lineTo(-8, -55);
    ctx.moveTo(8, -55);
    ctx.lineTo(22, -55);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -40, 5, 0, Math.PI * 2);
    ctx.fill();
  } else if (mood === 'shocked') {
    ctx.beginPath();
    ctx.arc(-15, -56, 8, 0, Math.PI * 2);
    ctx.arc(15, -56, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff6b6b';
    ctx.beginPath();
    ctx.arc(0, -39, 7, 0, Math.PI * 2);
    ctx.fill();
  } else if (mood === 'thinking') {
    ctx.beginPath();
    ctx.arc(-15, -56, 6, 0, Math.PI * 2);
    ctx.arc(15, -59, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-12, -39);
    ctx.lineTo(14, -42);
    ctx.stroke();
  } else {
    // Happy / cheering
    ctx.beginPath();
    ctx.arc(-15, -56, 7, 0, Math.PI * 2);
    ctx.arc(15, -56, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, -47, 16, 0.15, Math.PI - 0.15);
    ctx.stroke();
  }

  // Optional Santa Hat
  if (santaHat) {
    ctx.fillStyle = '#dc2626';
    ctx.strokeStyle = '#7f1d1d';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-44, -82);
    ctx.quadraticCurveTo(2, -155, 54, -92);
    ctx.lineTo(44, -80);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // White fur trim
    drawRoundRect(ctx, -48, -94, 96, 20, 10);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    // White pom-pom
    ctx.beginPath();
    ctx.arc(54, -88 + Math.sin(t * 5) * 3, 12, 0, Math.PI * 2);
    ctx.fill();
  }

  // Optional space helmet
  if (helmet) {
    ctx.strokeStyle = 'rgba(200,245,255,0.85)';
    ctx.fillStyle = 'rgba(180,235,255,0.18)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, -56, 62, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

// =========================================================================
// 60 Dedicated Scene Renderers
// =========================================================================

const SCENES = {
  // ---------------- 12 MULTI-ZONE BONUS PUZZLES ----------------

  'raining-cats-and-dogs'(ctx, t, p) {
    drawStageBackdrop(ctx, 'ocean', t);
    // Storm clouds across top row
    drawCloud(ctx, 160, 95, 1.35, null, true);
    drawCloud(ctx, 480, 82, 1.65, null, true);
    drawCloud(ctx, 800, 96, 1.35, null, true);

    // Rain streaks across whole frame
    ctx.strokeStyle = 'rgba(180,225,255,0.55)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 36; i++) {
      const rx = ((i * 89 + t * 80) % (STAGE_W + 60)) - 30;
      const ry = ((i * 131 + t * 340) % STAGE_H);
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 10, ry + 26);
      ctx.stroke();
    }

    // Falling cats & dogs in all 3 columns so every bonus tile reveals part of the joke
    const animals = [
      { e: '🐱', x: 150, sp: 110, off: 0 },
      { e: '🐶', x: 340, sp: 130, off: 1.5 },
      { e: '😺', x: 520, sp: 100, off: 0.8 },
      { e: '🐕', x: 690, sp: 120, off: 2.2 },
      { e: '🐈', x: 830, sp: 115, off: 0.4 },
      { e: '🐩', x: 250, sp: 95, off: 3.1 },
    ];
    animals.forEach((a) => {
      const y = ((t * a.sp + a.off * 130) % (STAGE_H - 60)) + 40;
      drawEmoji(ctx, a.e, a.x, y, 76, { rotation: Math.sin(t * 2 + a.off) * 0.25 });
    });

    // Sidewalk & puddles + Chippy with umbrella at bottom
    ctx.fillStyle = '#384666';
    ctx.fillRect(0, 445, STAGE_W, 95);
    ctx.fillStyle = '#5ebaff';
    ctx.beginPath();
    ctx.ellipse(220, 490, 95, 18, 0, 0, Math.PI * 2);
    ctx.ellipse(740, 495, 110, 20, 0, 0, Math.PI * 2);
    ctx.fill();
    drawChippy(ctx, 480, 405, { scale: 0.82, mood: 'shocked', t });
    drawEmoji(ctx, '☂️', 480, 295, 128);
  },

  'elephant-in-the-room'(ctx, t) {
    drawStageBackdrop(ctx, 'room', t);
    // Wallpaper stripes
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    for (let x = 0; x < STAGE_W; x += 64) ctx.fillRect(x, 0, 26, 390);
    // Floor
    ctx.fillStyle = '#754724';
    ctx.fillRect(0, 390, STAGE_W, 150);
    // Corner lamp & wall art so outer tiles clearly say "living room"
    drawEmoji(ctx, '🖼️', 140, 125, 92);
    drawEmoji(ctx, '🪟', 820, 140, 108);
    drawEmoji(ctx, '🪴', 110, 360, 90);
    drawEmoji(ctx, '🛋️', 780, 380, 145);
    // Giant elephant filling the whole center!
    const sway = Math.sin(t * 1.8) * 6;
    drawEmoji(ctx, '🐘', 475, 255 + sway, 320);
    drawChippy(ctx, 180, 405, { scale: 0.72, mood: 'thinking', t });
    drawEmoji(ctx, '❓', 180, 285, 58, { scale: 1 + Math.sin(t * 5) * 0.1 });
  },

  'big-fish-in-a-small-pond'(ctx, t) {
    drawStageBackdrop(ctx, 'grass', t);
    // Reeds, ducks & flowers in outer tiles
    drawTree(ctx, 120, 230, 1.05, '#2b9e4b');
    drawTree(ctx, 850, 240, 1.1, '#258a40');
    drawEmoji(ctx, '🌷', 150, 460, 62);
    drawEmoji(ctx, '🦆', 800, 455, 68);
    drawEmoji(ctx, '🪷', 255, 435, 60);
    // Tiny little round pond
    ctx.fillStyle = '#1f9cff';
    ctx.strokeStyle = '#9b8b72';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.ellipse(480, 420, 165, 58, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Comically huge fish squeezed inside the tiny pond
    drawEmoji(ctx, '🐠', 480, 290 + Math.sin(t * 2.5) * 8, 290);
    // Splashing drops around it
    ctx.fillStyle = '#bce8ff';
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05 + t * 2;
      ctx.beginPath();
      ctx.arc(480 + Math.cos(a) * 165, 395 + Math.sin(a) * 28, 10, 0, Math.PI * 2);
      ctx.fill();
    }
  },

  'barking-up-the-wrong-tree'(ctx, t) {
    drawStageBackdrop(ctx, 'grass', t);
    drawTree(ctx, 250, 270, 1.55, '#2f9642');
    drawTree(ctx, 730, 270, 1.55, '#3aa84c');
    drawSignpost(ctx, 250, 155, 'WRONG', '#ffdddd', '#a81c1c');
    drawSignpost(ctx, 730, 155, 'RIGHT', '#dcfce7', '#166534');
    // Laughing squirrel high up on RIGHT tree
    drawEmoji(ctx, '🐿️', 735, 295 + Math.sin(t * 4) * 5, 86);
    // Barking puppy bottom-left aimed up at WRONG tree
    drawEmoji(ctx, '🐕', 165, 425, 118, { rotation: -0.15 });
    const woofPulse = 0.85 + Math.sin(t * 8) * 0.12;
    draw3DBlockText(ctx, 'WOOF!', 345, 370, { size: 46, color: '#fff', depthColor: '#c74200', scale: woofPulse, rotation: -0.18 });
    draw3DBlockText(ctx, 'BARK!', 175, 295, { size: 42, color: '#ffe561', depthColor: '#8c3b00', scale: woofPulse, rotation: -0.12 });
  },

  'burning-the-candle-at-both-ends'(ctx, t) {
    drawStageBackdrop(ctx, 'night', t);
    // Horizontal giant candle spanning middle across all 3 columns
    ctx.save();
    drawRoundRect(ctx, 130, 230, 700, 108, 22);
    const cg = ctx.createLinearGradient(0, 230, 0, 338);
    cg.addColorStop(0, '#fffdf5');
    cg.addColorStop(0.5, '#f2e6cf');
    cg.addColorStop(1, '#d9c59e');
    ctx.fillStyle = cg;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#99825a';
    ctx.stroke();

    // Wax drips both ends
    ctx.fillStyle = '#fff5dc';
    ctx.beginPath();
    ctx.arc(170, 338, 18, 0, Math.PI * 2);
    ctx.arc(205, 355 + Math.sin(t * 2) * 4, 13, 0, Math.PI * 2);
    ctx.arc(760, 338, 18, 0, Math.PI * 2);
    ctx.arc(795, 358 + Math.cos(t * 2) * 4, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Both glowing flames left and right
    drawFlame(ctx, 98, 282, 1.55, t);
    drawFlame(ctx, 862, 282, 1.55, t + 1.1);
    drawEmoji(ctx, '🔥', 120, 200, 64, { rotation: -0.6 });
    drawEmoji(ctx, '🔥', 840, 200, 64, { rotation: 0.6 });
    drawClock(ctx, 480, 118, 52, t);
    drawChippy(ctx, 480, 420, { scale: 0.85, mood: 'shocked', t });
  },

  'light-at-the-end-of-the-tunnel'(ctx, t) {
    ctx.fillStyle = '#0c0d18';
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    // Perspective brick tunnel rings converging to center
    const rings = 9;
    for (let i = 0; i < rings; i++) {
      const k = 1 - i / rings;
      const w = STAGE_W * (0.14 + k * 0.92);
      const h = STAGE_H * (0.18 + k * 0.92);
      const shade = Math.floor(24 + i * 16);
      ctx.strokeStyle = `rgb(${shade + 25}, ${shade}, ${shade + 8})`;
      ctx.lineWidth = 28 * k + 8;
      ctx.beginPath();
      ctx.ellipse(STAGE_W / 2, STAGE_H / 2 + 20, w / 2, h / 2, 0, Math.PI * 0.9, Math.PI * 2.1);
      ctx.stroke();
    }
    // Radiating sunburst at far end
    const pulse = 1 + Math.sin(t * 4) * 0.08;
    const lg = ctx.createRadialGradient(STAGE_W / 2, STAGE_H / 2 + 10, 12, STAGE_W / 2, STAGE_H / 2 + 10, 260 * pulse);
    lg.addColorStop(0, '#fffce0');
    lg.addColorStop(0.28, '#ffd84d');
    lg.addColorStop(0.65, 'rgba(255,190,40,0.28)');
    lg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = lg;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    drawEmoji(ctx, '💡', STAGE_W / 2, STAGE_H / 2 + 8, 128, { scale: pulse });
    // Railroad tracks leading toward light
    ctx.strokeStyle = '#6c7285';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(150, STAGE_H);
    ctx.lineTo(445, STAGE_H / 2 + 52);
    ctx.moveTo(810, STAGE_H);
    ctx.lineTo(515, STAGE_H / 2 + 52);
    ctx.stroke();
  },

  'money-doesnt-grow-on-trees'(ctx, t) {
    drawStageBackdrop(ctx, 'grass', t);
    drawTree(ctx, 480, 290, 2.0, '#2a8f41');
    // Banknotes sprouting all across upper canopy
    const bills = [
      [330, 110], [450, 80], [585, 105], [275, 195], [405, 165], [535, 170], [665, 190], [360, 240], [595, 245],
    ];
    bills.forEach(([bx, by], idx) => {
      drawEmoji(ctx, '💵', bx, by + Math.sin(t * 2 + idx) * 6, 72, { rotation: Math.sin(idx) * 0.4 });
    });
    drawEmoji(ctx, '🪙', 485, 225, 58);
    // Giant red prohibition slash across the money tree
    drawRedProhibition(ctx, 480, 245, 175, 0.92);
    drawChippy(ctx, 160, 410, { scale: 0.85, mood: 'thinking', t });
    drawEmoji(ctx, '💧', 250, 355, 54);
  },

  'tip-of-the-iceberg'(ctx, t) {
    drawStageBackdrop(ctx, 'ocean', t);
    drawEmoji(ctx, '🐦', 190, 95, 58);
    drawEmoji(ctx, '🐦', 790, 115, 52);
    // Massive underwater iceberg spanning bottom tiles
    ctx.save();
    const ig = ctx.createLinearGradient(0, 220, 0, 520);
    ig.addColorStop(0, '#c8f5ff');
    ig.addColorStop(0.5, '#59c9f5');
    ig.addColorStop(1, '#1d6fb8');
    ctx.fillStyle = ig;
    ctx.beginPath();
    ctx.moveTo(415, 245);
    ctx.lineTo(250, 330);
    ctx.lineTo(215, 465);
    ctx.lineTo(445, 522);
    ctx.lineTo(745, 478);
    ctx.lineTo(715, 345);
    ctx.lineTo(545, 245);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.restore();

    // Translucent water band
    ctx.fillStyle = 'rgba(15, 122, 200, 0.45)';
    ctx.fillRect(0, 240, STAGE_W, 300);
    drawWaterWaves(ctx, 242, t, 'rgba(38,162,255,0.22)');

    // Tiny white snow tip peeking above the waves
    ctx.fillStyle = '#f2fcff';
    ctx.strokeStyle = '#b4e5fa';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(412, 248);
    ctx.lineTo(478, 122);
    ctx.lineTo(548, 248);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    drawArrow(ctx, 645, 130, 520, 168, '#ffd94d', 12);
    draw3DBlockText(ctx, 'TIP!', 720, 118, { size: 54, color: '#ffe361', depthColor: '#7a3f00' });
  },

  'the-ball-is-in-your-court'(ctx, t) {
    drawStageBackdrop(ctx, 'sky', t);
    // Perspective green/blue tennis court
    ctx.fillStyle = '#2d8a4e';
    ctx.fillRect(0, 130, STAGE_W, 410);
    ctx.fillStyle = '#2f6fad';
    ctx.beginPath();
    ctx.moveTo(220, 145);
    ctx.lineTo(740, 145);
    ctx.lineTo(900, 520);
    ctx.lineTo(60, 520);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    ctx.stroke();
    // Center service line
    ctx.beginPath();
    ctx.moveTo(480, 145);
    ctx.lineTo(480, 520);
    ctx.stroke();
    // Net across middle
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(100, 275, 760, 44);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(100, 275);
    ctx.lineTo(860, 275);
    ctx.stroke();
    draw3DBlockText(ctx, 'MY COURT', 480, 200, { size: 40, color: '#d7ecff', depthColor: '#103559' });
    draw3DBlockText(ctx, 'YOUR COURT', 480, 468, { size: 56, color: '#ffe354', depthColor: '#0e3254' });
    // Bouncing bright tennis ball on YOUR COURT
    const bounce = Math.abs(Math.sin(t * 5)) * 75;
    drawEmoji(ctx, '🎾', 480, 385 - bounce, 98);
    drawArrow(ctx, 250, 370, 405, 395, '#ffdf40', 12);
  },

  'over-the-moon'(ctx, t) {
    drawStageBackdrop(ctx, 'night', t);
    drawMoon(ctx, 480, 345, 132, '#ffe88a', true);
    // Rainbow arc across upper sky showing the jump path
    ctx.strokeStyle = 'rgba(255,232,120,0.45)';
    ctx.lineWidth = 8;
    ctx.setLineDash([16, 14]);
    ctx.beginPath();
    ctx.arc(480, 345, 255, Math.PI * 1.12, Math.PI * 1.88);
    ctx.stroke();
    ctx.setLineDash([]);
    // Chippy in space helmet leaping in an arc over the moon
    const phase = (Math.sin(t * 1.6) + 1) / 2;
    const ang = Math.PI * (1.16 + phase * 0.68);
    const cx = 480 + Math.cos(ang) * 240;
    const cy = 345 + Math.sin(ang) * 240;
    drawChippy(ctx, cx, cy, { scale: 0.78, mood: 'cheering', helmet: true, t, rotation: (phase - 0.5) * 0.5 });
    drawEmoji(ctx, '✨', 200, 120, 62);
    drawEmoji(ctx, '✨', 775, 125, 62);
  },

  'walking-on-eggshells'(ctx, t) {
    drawStageBackdrop(ctx, 'warm', t);
    // Countertop floor
    ctx.fillStyle = '#d9b589';
    ctx.fillRect(0, 385, STAGE_W, 155);
    // Row of eggshells across all 3 bottom tiles
    for (let i = 0; i < 6; i++) {
      const ex = 115 + i * 146;
      drawEmoji(ctx, i % 2 === 0 ? '🥚' : '🐣', ex, 412, 86);
      drawEmoji(ctx, '💥', ex, 445, 36, { alpha: 0.55 });
    }
    // Chippy carefully tiptoeing across top of eggshells
    const wx = 190 + ((t * 90) % 580);
    drawChippy(ctx, wx, 260 + Math.abs(Math.sin(t * 5)) * 12, {
      scale: 0.95,
      mood: 'shocked',
      armWave: Math.sin(t * 6) * 0.8,
      walk: t * 0.8,
      t,
    });
    draw3DBlockText(ctx, 'CRACK!', 480, 92, { size: 54, color: '#fff', depthColor: '#8c3100' });
  },

  'out-of-this-world'(ctx, t) {
    drawStageBackdrop(ctx, 'space', t);
    // Swirling planets & stars in outer tiles
    drawEmoji(ctx, '🪐', 160, 130, 110);
    drawEmoji(ctx, '✨', 810, 110, 72);
    drawEmoji(ctx, '☄️', 780, 390, 92);
    drawEmoji(ctx, '🌍', 240, 395, 185, { rotation: t * 0.25 });
    drawSignpost(ctx, 430, 275, 'EXIT →', '#ffe35c', '#593300');
    // Rocket blasting away from Earth out into space
    const rx = 380 + ((t * 110) % 420);
    const ry = 320 - ((t * 68) % 240);
    drawEmoji(ctx, '🚀', rx, ry, 135, { rotation: 0.22 });
    drawArrow(ctx, 355, 345, 650, 175, '#ffdf40', 12);
  },

  // ---------------- 24 STARTER CATCHPHRASES ----------------

  'head-over-heels'(ctx, t, p) {
    drawStageBackdrop(ctx, 'studio', t);
    const s1 = easeOutBack(seg(p, 0, 0.35));
    const s2 = easeOutBack(seg(p, 0.28, 0.65));
    const s3 = seg(p, 0.62, 1.0);
    // Giant smiling HEAD floating above
    drawEmoji(ctx, '😁', 480, 148 + Math.sin(t * 3) * 10, 155, { scale: s1 });
    // Red high HEELS below
    drawEmoji(ctx, '👠', 420, 385, 130, { scale: s2, rotation: -0.08 });
    drawEmoji(ctx, '👠', 555, 385, 130, { scale: s2, rotation: 0.08, scaleX: -1 });
    // Dividing line emphasis
    if (s3 > 0) {
      ctx.save();
      ctx.globalAlpha = s3;
      ctx.strokeStyle = '#ffdf4d';
      ctx.lineWidth = 8;
      ctx.setLineDash([16, 10]);
      ctx.beginPath();
      ctx.moveTo(290, 272);
      ctx.lineTo(670, 272);
      ctx.stroke();
      ctx.restore();
    }
  },

  'sleeping-on-the-job'(ctx, t, p) {
    drawStageBackdrop(ctx, 'studio', t);
    draw3DBlockText(ctx, 'JOB', 480, 355, { size: 175, color: '#ffcf3d', depthColor: '#6b3500', scale: easeOutBack(seg(p, 0, 0.4)) });
    const cScale = easeOut(seg(p, 0.25, 0.65));
    drawChippy(ctx, 480, 225, { scale: 0.92 * cScale, mood: 'sleeping', rotation: -Math.PI / 2.2, t });
    // Floating ZZZs
    const zP = seg(p, 0.55, 1);
    if (zP > 0) {
      for (let i = 0; i < 3; i++) {
        const yOff = ((t * 48 + i * 38) % 110);
        draw3DBlockText(ctx, 'Z', 565 + i * 38, 185 - yOff, { size: 42 + i * 14, color: '#8ae8ff', depthColor: '#0e3c6b', alpha: zP });
      }
    }
  },

  'back-to-square-one'(ctx, t, p) {
    drawStageBackdrop(ctx, 'mint', t);
    const nums = ['1', '2', '3', '4'];
    nums.forEach((n, i) => {
      const x = 185 + i * 195;
      const fill = i === 0 ? '#ffd940' : '#f2f7ff';
      drawRoundRect(ctx, x - 72, 235, 144, 144, 18);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#0d3d35';
      ctx.stroke();
      draw3DBlockText(ctx, n, x, 308, { size: 84, color: i === 0 ? '#d92638' : '#1b3c70', depthColor: '#0a162b' });
    });
    // Looping arrow curving back from 4 to 1
    ctx.save();
    ctx.globalAlpha = seg(p, 0.2, 0.75);
    ctx.strokeStyle = '#ffdf40';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(770, 222);
    ctx.quadraticCurveTo(480, 48, 195, 200);
    ctx.stroke();
    drawArrow(ctx, 235, 162, 185, 222, '#ffdf40', 12);
    ctx.restore();
    // Game piece bouncing back to 1
    const u = (t * 0.7) % 1;
    const bx = 770 - u * 585;
    const by = 225 - Math.sin(u * Math.PI) * 145;
    drawEmoji(ctx, '🔴', bx, by, 56, { alpha: seg(p, 0.3, 0.8) });
  },

  'under-the-weather'(ctx, t, p) {
    drawStageBackdrop(ctx, 'ocean', t);
    drawCloud(ctx, 300, 125, 1.25, '#fff', true);
    drawCloud(ctx, 515, 108, 1.4, '#fff', true);
    drawEmoji(ctx, '☀️', 685, 118, 95);
    drawEmoji(ctx, '⚡', 455, 195, 68, { alpha: 0.4 + 0.6 * Math.abs(Math.sin(t * 4)) });
    drawEmoji(ctx, '🌧️', 310, 190, 74);
    drawEmoji(ctx, '💨', 625, 185, 68);
    const cs = easeOutBack(seg(p, 0.25, 0.7));
    drawChippy(ctx, 480, 385, { scale: 1.05 * cs, mood: 'shocked', scarf: true, t });
    drawEmoji(ctx, '🤒', 595, 315, 68, { alpha: seg(p, 0.55, 1) });
  },

  'man-overboard'(ctx, t, p) {
    drawStageBackdrop(ctx, 'ocean', t);
    // Wooden plank displaying the word BOARD
    drawRoundRect(ctx, 210, 305, 540, 112, 14);
    ctx.fillStyle = '#9e622b';
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#4d2b0d';
    ctx.stroke();
    draw3DBlockText(ctx, 'BOARD', 480, 362, { size: 96, color: '#fff3d1', depthColor: '#452408' });
    // Man hovering directly over the plank
    const bob = Math.sin(t * 3.5) * 18;
    drawEmoji(ctx, '🧍‍♂️', 480, 185 + bob, 145, { scale: easeOutBack(seg(p, 0.2, 0.65)) });
    drawWaterWaves(ctx, 455, t, '#0c68c4');
  },

  'once-in-a-blue-moon'(ctx, t, p) {
    drawStageBackdrop(ctx, 'night', t);
    drawMoon(ctx, 480, 270, 185, '#2986ff', false);
    draw3DBlockText(ctx, 'ONCE', 480, 270, {
      size: 112,
      color: '#ffffff',
      depthColor: '#0c2f7a',
      scale: easeOutBack(seg(p, 0.3, 0.7)),
    });
  },

  'reading-between-the-lines'(ctx, t, p) {
    drawStageBackdrop(ctx, 'studio', t);
    const barAlpha = easeOut(seg(p, 0, 0.4));
    ctx.save();
    ctx.globalAlpha = barAlpha;
    ctx.fillStyle = '#ffdf4d';
    drawRoundRect(ctx, 110, 152, 740, 26, 12);
    ctx.fill();
    drawRoundRect(ctx, 110, 362, 740, 26, 12);
    ctx.fill();
    ctx.restore();
    draw3DBlockText(ctx, 'READING', 480, 270, {
      size: 116,
      color: '#ffffff',
      depthColor: '#16296b',
      scale: easeOutBack(seg(p, 0.25, 0.7)),
    });
  },

  'pie-in-the-sky'(ctx, t, p) {
    drawStageBackdrop(ctx, 'sky', t);
    drawCloud(ctx, 210 + Math.sin(t * 0.7) * 20, 150, 1.3);
    drawCloud(ctx, 760 + Math.cos(t * 0.6) * 20, 180, 1.35);
    drawCloud(ctx, 480, 390, 1.55);
    drawEmoji(ctx, '🥧', 480, 225 + Math.sin(t * 2.5) * 16, 195, { scale: easeOutBack(seg(p, 0.2, 0.65)) });
    drawEmoji(ctx, '✨', 320, 155, 58, { alpha: seg(p, 0.55, 1) });
    drawEmoji(ctx, '✨', 645, 155, 58, { alpha: seg(p, 0.55, 1) });
  },

  'piece-of-cake'(ctx, t, p) {
    drawStageBackdrop(ctx, 'warm', t);
    const s = easeOutBack(seg(p, 0, 0.5));
    drawEmoji(ctx, '🍰', 480, 275 + Math.sin(t * 2.6) * 12, 240, { scale: s });
    drawEmoji(ctx, '✨', 290, 170, 74, { scale: 0.9 + Math.sin(t * 4) * 0.15, alpha: seg(p, 0.45, 0.9) });
    drawEmoji(ctx, '✨', 670, 170, 74, { scale: 0.9 + Math.cos(t * 4) * 0.15, alpha: seg(p, 0.45, 0.9) });
  },

  'spill-the-beans'(ctx, t, p) {
    drawStageBackdrop(ctx, 'mint', t);
    // Tilted tin can
    ctx.save();
    ctx.translate(315, 225);
    ctx.rotate(0.75 + Math.sin(t * 2) * 0.08);
    drawRoundRect(ctx, -65, -90, 130, 175, 14);
    ctx.fillStyle = '#cf2e2e';
    ctx.fill();
    ctx.strokeStyle = '#ffd599';
    ctx.lineWidth = 6;
    ctx.stroke();
    draw3DBlockText(ctx, 'BEANS', 0, 0, { size: 30, color: '#ffe57f', depthColor: '#660b0b', depth: 2 });
    ctx.restore();
    // Cascading beans
    const spill = seg(p, 0.25, 0.95);
    for (let i = 0; i < 16; i++) {
      const k = ((t * 0.9 + i * 0.13) % 1);
      const bx = 395 + k * 290 + (i % 3) * 28;
      const by = 245 + k * k * 215;
      if (spill > 0) {
        ctx.fillStyle = i % 2 === 0 ? '#a64d24' : '#c96f32';
        ctx.beginPath();
        ctx.ellipse(bx, by, 18, 12, k * 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    drawEmoji(ctx, '🫘', 575, 420, 96, { alpha: spill });
  },

  'break-the-ice'(ctx, t, p) {
    drawStageBackdrop(ctx, 'ocean', t);
    const swing = Math.sin(t * 3.5);
    const split = swing > 0.3 ? 28 : 6;
    // Left half & right half ice blocks
    drawIceBlock(ctx, 415 - split, 320, 150, 195);
    drawIceBlock(ctx, 545 + split, 320, 150, 195);
    drawEmoji(ctx, '🔨', 485, 155 + swing * 22, 145, { rotation: -0.7 + swing * 0.4 });
    drawEmoji(ctx, '💥', 480, 265, 96, { alpha: swing > 0.25 ? 1 : 0.25, scale: 0.9 + seg(p, 0.3, 0.8) * 0.3 });
  },

  'cry-over-spilt-milk'(ctx, t, p) {
    drawStageBackdrop(ctx, 'studio', t);
    // Spilt puddle of milk
    ctx.fillStyle = '#f8fbff';
    ctx.beginPath();
    ctx.ellipse(520, 405, 185, 42, 0, 0, Math.PI * 2);
    ctx.fill();
    drawEmoji(ctx, '🥛', 330, 345, 118, { rotation: 1.45 });
    // Word CRY weeping over it
    draw3DBlockText(ctx, 'CRY', 495, 165, { size: 132, color: '#8cd9ff', depthColor: '#0e3c6b', scale: easeOutBack(seg(p, 0.2, 0.6)) });
    for (let i = 0; i < 4; i++) {
      const ty = 225 + ((t * 110 + i * 38) % 150);
      drawEmoji(ctx, '💧', 420 + i * 52, ty, 44, { alpha: seg(p, 0.4, 0.9) });
    }
  },

  'butterflies-in-my-stomach'(ctx, t, p) {
    drawStageBackdrop(ctx, 'studio', t);
    drawChippy(ctx, 480, 285, { scale: 1.85, mood: 'shocked', xray: true, t });
    // Colorful fluttering butterflies inside Chippy's glowing belly screen
    for (let i = 0; i < 3; i++) {
      const a = t * 3 + i * 2.1;
      const bx = 480 + Math.cos(a) * 26;
      const by = 320 + Math.sin(a * 1.4) * 20;
      drawEmoji(ctx, '🦋', bx, by, 44, { scale: easeOutBack(seg(p, 0.25 + i * 0.1, 0.7)) });
    }
  },

  'time-flies'(ctx, t, p) {
    drawStageBackdrop(ctx, 'sky', t);
    const fx = 180 + ((t * 140) % 620);
    const fy = 260 + Math.sin(t * 4) * 35;
    // Feathery wings flapping on either side of alarm clock
    const flap = Math.sin(t * 14) * 0.45;
    ctx.save();
    ctx.translate(fx, fy);
    drawEmoji(ctx, '🪽', -95, -10, 95, { rotation: -0.25 + flap, scaleX: -1 });
    drawEmoji(ctx, '🪽', 95, -10, 95, { rotation: 0.25 - flap });
    drawClock(ctx, 0, 0, 68, t);
    ctx.restore();
    drawCloud(ctx, 210, 420, 1.2, '#fff');
    drawCloud(ctx, 760, 120, 1.1, '#fff');
    void p;
  },

  'cat-got-your-tongue'(ctx, t, p) {
    drawStageBackdrop(ctx, 'warm', t);
    drawEmoji(ctx, '😼', 370, 275, 215, { scale: easeOutBack(seg(p, 0, 0.45)) });
    drawEmoji(ctx, '👅', 610, 275 + Math.sin(t * 3.5) * 14, 155, { scale: easeOutBack(seg(p, 0.3, 0.7)) });
    drawArrow(ctx, 495, 275, 540, 275, '#fff', 10);
  },

  'let-the-cat-out-of-the-bag'(ctx, t, p) {
    drawStageBackdrop(ctx, 'studio', t);
    const pop = Math.sin(t * 3) * 18;
    //Burlap bag
    drawRoundRect(ctx, 355, 255, 250, 205, 42);
    ctx.fillStyle = '#c49a6c';
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#5e401e';
    ctx.stroke();
    draw3DBlockText(ctx, 'BAG', 480, 368, { size: 68, color: '#fff2d6', depthColor: '#4f3314', depth: 4 });
    // Cat springing out the top
    drawEmoji(ctx, '🐱', 480, 185 - Math.abs(pop), 165, { scale: easeOutBack(seg(p, 0.25, 0.65)) });
    drawEmoji(ctx, '💨', 345, 215, 62, { alpha: seg(p, 0.5, 1) });
    drawEmoji(ctx, '💨', 620, 215, 62, { alpha: seg(p, 0.5, 1), scaleX: -1 });
  },

  'hit-the-nail-on-the-head'(ctx, t, p) {
    drawStageBackdrop(ctx, 'studio', t);
    // Plank
    ctx.fillStyle = '#996030';
    ctx.fillRect(140, 415, 680, 68);
    // Giant shiny nail
    ctx.fillStyle = '#c7d2e0';
    ctx.fillRect(462, 265, 36, 155);
    ctx.fillStyle = '#e5eef7';
    drawRoundRect(ctx, 415, 240, 130, 30, 8);
    ctx.fill();
    // Swinging hammer hitting right on top of the nail head
    const strike = Math.abs(Math.sin(t * 4));
    drawEmoji(ctx, '🔨', 595 - strike * 55, 145 + strike * 55, 155, { rotation: -0.9 + strike * 0.45 });
    drawEmoji(ctx, '💥', 480, 222, 92, { alpha: strike > 0.72 ? 1 : 0.2, scale: easeOutBack(seg(p, 0.3, 0.8)) });
  },

  'couch-potato'(ctx, t, p) {
    drawStageBackdrop(ctx, 'room', t);
    drawEmoji(ctx, '🛋️', 480, 325, 300);
    drawEmoji(ctx, '🥔', 480, 250 + Math.sin(t * 2.5) * 6, 170, { scale: easeOutBack(seg(p, 0.2, 0.6)) });
    drawEmoji(ctx, '📺', 810, 285, 110, { alpha: seg(p, 0.4, 0.9) });
    drawEmoji(ctx, '🎮', 380, 300, 68, { alpha: seg(p, 0.55, 1) });
  },

  'hold-your-horses'(ctx, t, p) {
    drawStageBackdrop(ctx, 'grass', t);
    drawChippy(ctx, 480, 295, { scale: 1.15, mood: 'shocked', armWave: 0.4, t });
    drawEmoji(ctx, '🐴', 325, 255 + Math.sin(t * 3) * 8, 135, { scale: easeOutBack(seg(p, 0.2, 0.6)) });
    drawEmoji(ctx, '🐴', 635, 255 + Math.cos(t * 3) * 8, 135, { scale: easeOutBack(seg(p, 0.2, 0.6)), scaleX: -1 });
  },

  'heart-of-gold'(ctx, t, p) {
    drawStageBackdrop(ctx, 'studio', t);
    const pulse = 1 + Math.sin(t * 4) * 0.06;
    drawHeart(ctx, 480, 265, 240 * pulse * easeOutBack(seg(p, 0, 0.5)), '#ffd538', '#7d4b00');
    drawEmoji(ctx, '✨', 300, 155, 78, { alpha: seg(p, 0.4, 0.9) });
    drawEmoji(ctx, '✨', 665, 155, 78, { alpha: seg(p, 0.4, 0.9) });
    drawEmoji(ctx, '✨', 480, 425, 68, { alpha: seg(p, 0.4, 0.9) });
  },

  'cold-feet'(ctx, t, p) {
    drawStageBackdrop(ctx, 'ocean', t);
    const shiver = Math.sin(t * 28) * 3;
    drawIceBlock(ctx, 355 + shiver, 295, 175, 200);
    drawIceBlock(ctx, 605 - shiver, 295, 175, 200);
    drawEmoji(ctx, '🦶', 355 + shiver, 305, 125, { scale: easeOutBack(seg(p, 0.2, 0.6)) });
    drawEmoji(ctx, '🦶', 605 - shiver, 305, 125, { scale: easeOutBack(seg(p, 0.2, 0.6)), scaleX: -1 });
    drawEmoji(ctx, '❄️', 200, 155, 78);
    drawEmoji(ctx, '❄️', 760, 155, 78);
  },

  'two-peas-in-a-pod'(ctx, t, p) {
    drawStageBackdrop(ctx, 'mint', t);
    // Open green pea pod
    ctx.fillStyle = '#2da843';
    ctx.strokeStyle = '#145920';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.ellipse(480, 295, 290, 95, -0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#73d957';
    ctx.beginPath();
    ctx.ellipse(480, 292, 245, 65, -0.06, 0, Math.PI * 2);
    ctx.fill();
    // Two smiling peas
    const bob = Math.sin(t * 3) * 6;
    drawEmoji(ctx, '😊', 405, 290 + bob, 118, { scale: easeOutBack(seg(p, 0.2, 0.6)) });
    drawEmoji(ctx, '😊', 555, 285 - bob, 118, { scale: easeOutBack(seg(p, 0.3, 0.7)) });
    draw3DBlockText(ctx, 'POD', 480, 440, { size: 48, color: '#fff', depthColor: '#0e471a' });
  },

  'iced-tea'(ctx, t, p) {
    drawStageBackdrop(ctx, 'ocean', t);
    drawIceBlock(ctx, 480, 270, 260, 270);
    draw3DBlockText(ctx, 'T', 480, 275, {
      size: 195,
      color: '#ffffff',
      depthColor: '#125ea8',
      scale: easeOutBack(seg(p, 0.2, 0.6)),
    });
    drawEmoji(ctx, '❄️', 265, 165, 76);
    drawEmoji(ctx, '❄️', 695, 370, 76);
  },

  'fork-in-the-road'(ctx, t, p) {
    drawStageBackdrop(ctx, 'grass', t);
    // Asphalt highway splitting in a Y shape
    ctx.fillStyle = '#3b4252';
    ctx.beginPath();
    ctx.moveTo(410, 540);
    ctx.lineTo(150, 140);
    ctx.lineTo(290, 140);
    ctx.lineTo(480, 320);
    ctx.lineTo(670, 140);
    ctx.lineTo(810, 140);
    ctx.lineTo(550, 540);
    ctx.closePath();
    ctx.fill();
    // Yellow road dashes
    ctx.strokeStyle = '#ffdf40';
    ctx.lineWidth = 8;
    ctx.setLineDash([20, 18]);
    ctx.beginPath();
    ctx.moveTo(480, 530);
    ctx.lineTo(480, 365);
    ctx.stroke();
    ctx.setLineDash([]);
    // Giant silver fork standing right in the fork
    drawEmoji(ctx, '🍴', 480, 250 + Math.sin(t * 2) * 6, 195, { scale: easeOutBack(seg(p, 0.2, 0.65)) });
  },

  // ---------------- 24 SUPER CATCHPHRASES ----------------

  'apple-of-my-eye'(ctx, t, p) {
    drawStageBackdrop(ctx, 'studio', t);
    // Giant eye outline
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#1f2b54';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.ellipse(480, 270, 270, 140, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Crisp apple as pupil
    drawEmoji(ctx, '🍎', 480 + Math.sin(t * 2) * 18, 270, 165, { scale: easeOutBack(seg(p, 0.2, 0.6)) });
  },

  'brain-freeze'(ctx, t, p) {
    drawStageBackdrop(ctx, 'ocean', t);
    const sh = Math.sin(t * 26) * 2.5;
    drawIceBlock(ctx, 480 + sh, 265, 290, 240);
    drawEmoji(ctx, '🧠', 480 + sh, 270, 185, { scale: easeOutBack(seg(p, 0.15, 0.55)) });
    drawEmoji(ctx, '❄️', 270, 145, 76);
    drawEmoji(ctx, '🥤', 725, 345, 110);
  },

  'top-banana'(ctx, t, p) {
    drawStageBackdrop(ctx, 'studio', t);
    // Winner's podium
    drawRoundRect(ctx, 385, 325, 190, 175, 10);
    ctx.fillStyle = '#ffd540';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#7d4a00';
    ctx.stroke();
    draw3DBlockText(ctx, '1', 480, 412, { size: 96, color: '#fff', depthColor: '#7d4a00' });
    draw3DBlockText(ctx, 'TOP', 480, 355, { size: 28, color: '#7d4a00', depthColor: '#ffe97a', strokeColor: '#fff', depth: 2 });
    drawRoundRect(ctx, 210, 390, 165, 110, 10);
    ctx.fillStyle = '#cbd5e1';
    ctx.fill();
    draw3DBlockText(ctx, '2', 292, 445, { size: 68, color: '#fff', depthColor: '#334155' });
    drawRoundRect(ctx, 585, 415, 165, 85, 10);
    ctx.fillStyle = '#d97736';
    ctx.fill();
    draw3DBlockText(ctx, '3', 668, 456, { size: 62, color: '#fff', depthColor: '#7c2d12' });

    // Custom vector curved yellow banana wearing a gleaming gold crown (always visible!)
    const bob = Math.sin(t * 4) * 8;
    const bScale = 0.85 + 0.15 * easeOutBack(seg(p, 0, 0.45));
    ctx.save();
    ctx.translate(480, 222 + bob);
    ctx.scale(bScale, bScale);
    // Banana body
    ctx.beginPath();
    ctx.moveTo(-48, -68);
    ctx.quadraticCurveTo(-86, 8, -28, 86);
    ctx.quadraticCurveTo(22, 104, 62, 74);
    ctx.quadraticCurveTo(8, 56, -2, -2);
    ctx.quadraticCurveTo(-12, -48, -32, -74);
    ctx.closePath();
    const bg = ctx.createLinearGradient(-65, -60, 50, 80);
    bg.addColorStop(0, '#fff37a');
    bg.addColorStop(0.55, '#ffd426');
    bg.addColorStop(1, '#d99100');
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#6b3e00';
    ctx.lineJoin = 'round';
    ctx.stroke();
    // Brown stem & tip
    ctx.fillStyle = '#5e3a16';
    ctx.fillRect(-46, -86, 16, 20);
    ctx.beginPath();
    ctx.arc(62, 74, 8, 0, Math.PI * 2);
    ctx.fill();
    // Highlight streak
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-36, -34);
    ctx.quadraticCurveTo(-48, 12, -16, 56);
    ctx.stroke();
    // Happy cartoon face
    ctx.fillStyle = '#3b2100';
    ctx.beginPath();
    ctx.arc(-28, 8, 6, 0, Math.PI * 2);
    ctx.arc(-8, 4, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#3b2100';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(-18, 18, 12, 0.2, Math.PI - 0.2);
    ctx.stroke();
    // Gleaming gold crown on top!
    ctx.fillStyle = '#ffd94d';
    ctx.strokeStyle = '#7d4a00';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-66, -78);
    ctx.lineTo(-74, -124);
    ctx.lineTo(-48, -104);
    ctx.lineTo(-32, -132);
    ctx.lineTo(-14, -102);
    ctx.lineTo(8, -122);
    ctx.lineTo(-4, -78);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    drawEmoji(ctx, '✨', 330, 145, 64);
    drawEmoji(ctx, '✨', 630, 145, 64);
  },

  'hot-dog'(ctx, t, p) {
    drawStageBackdrop(ctx, 'warm', t);
    drawFlame(ctx, 290, 300, 1.5, t);
    drawFlame(ctx, 670, 300, 1.5, t + 1);
    drawEmoji(ctx, '🥵', 480, 115, 76);
    drawEmoji(ctx, '🐕', 480, 315, 220, { scale: easeOutBack(seg(p, 0.15, 0.5)) });
  },

  'night-owl'(ctx, t, p) {
    drawStageBackdrop(ctx, 'night', t);
    drawMoon(ctx, 745, 130, 85, '#ffe785', false);
    drawEmoji(ctx, '🦉', 460, 295, 240, { scale: easeOutBack(seg(p, 0.15, 0.55)) });
    drawEmoji(ctx, '💤', 290, 155, 68, { alpha: 0.4 });
  },

  'bookworm'(ctx, t, p) {
    drawStageBackdrop(ctx, 'mint', t);
    drawEmoji(ctx, '📖', 480, 310, 290);
    drawEmoji(ctx, '🐛', 480, 200 + Math.sin(t * 3) * 10, 155, { scale: easeOutBack(seg(p, 0.2, 0.6)) });
    drawEmoji(ctx, '🤓', 665, 165, 76, { alpha: seg(p, 0.45, 0.9) });
  },

  'sweet-tooth'(ctx, t, p) {
    drawStageBackdrop(ctx, 'warm', t);
    drawEmoji(ctx, '🦷', 480, 295, 245, { scale: easeOutBack(seg(p, 0.15, 0.55)) });
    drawEmoji(ctx, '🍭', 310, 195, 105, { rotation: -0.35 });
    drawEmoji(ctx, '🍬', 655, 195, 105, { rotation: 0.35 });
    drawEmoji(ctx, '🧁', 640, 385, 92);
  },

  'ring-a-bell'(ctx, t, p) {
    drawStageBackdrop(ctx, 'studio', t);
    const swing = Math.sin(t * 9) * 0.28;
    drawEmoji(ctx, '🔔', 480, 265, 240, { rotation: swing, scale: easeOutBack(seg(p, 0.1, 0.5)) });
    draw3DBlockText(ctx, 'DING!', 215, 185, { size: 52, color: '#ffe55c', depthColor: '#7a4500', rotation: -0.2 });
    draw3DBlockText(ctx, 'DONG!', 745, 185, { size: 52, color: '#ffe55c', depthColor: '#7a4500', rotation: 0.2 });
  },

  'at-the-drop-of-a-hat'(ctx, t, p) {
    drawStageBackdrop(ctx, 'studio', t);
    const y = 110 + ((t * 170) % 300);
    drawEmoji(ctx, '🎩', 480, y, 185, { rotation: Math.sin(t * 5) * 0.2 });
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 6;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(480 + i * 52, y - 140);
      ctx.lineTo(480 + i * 52, y - 85);
      ctx.stroke();
    }
    void p;
  },

  'a-shot-in-the-dark'(ctx, t, p) {
    ctx.fillStyle = '#070a18';
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    // Faint spotlight dartboard on right
    const glow = ctx.createRadialGradient(730, 270, 12, 730, 270, 130);
    glow.addColorStop(0, 'rgba(255,230,110,0.45)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(580, 120, 300, 300);
    drawEmoji(ctx, '🎯', 730, 270, 145);
    const dx = 180 + ((t * 320) % 520);
    drawEmoji(ctx, '🏹', dx, 270, 120);
    void p;
  },

  'on-cloud-nine'(ctx, t, p) {
    drawStageBackdrop(ctx, 'sky', t);
    drawCloud(ctx, 480, 355, 2.35, '#ffffff');
    draw3DBlockText(ctx, '9', 480, 365, { size: 120, color: '#ff4b72', depthColor: '#660b21' });
    drawChippy(ctx, 480, 185 + Math.sin(t * 2.5) * 10, { scale: 0.92 * easeOutBack(seg(p, 0.2, 0.6)), mood: 'cheering', t });
  },

  'split-second'(ctx, t, p) {
    drawStageBackdrop(ctx, 'studio', t);
    const gap = Math.sin(t * 2.5) * 14 + 26;
    draw3DBlockText(ctx, 'SEC', 385 - gap, 270, { size: 132, color: '#ffd940', depthColor: '#7a4500', align: 'right' });
    draw3DBlockText(ctx, 'OND', 575 + gap, 270, { size: 132, color: '#ffd940', depthColor: '#7a4500', align: 'left' });
    drawEmoji(ctx, '✂️', 480, 175 + Math.sin(t * 4) * 35, 118, { rotation: 1.55, alpha: seg(p, 0.2, 0.7) });
  },

  'square-meal'(ctx, t, p) {
    drawStageBackdrop(ctx, 'warm', t);
    ctx.strokeStyle = '#ffdf4d';
    ctx.lineWidth = 18;
    ctx.strokeRect(290, 95, 380, 350);
    drawEmoji(ctx, '🍽️', 480, 265, 195, { scale: easeOutBack(seg(p, 0.15, 0.55)) });
    draw3DBlockText(ctx, 'MEAL', 480, 415, { size: 58, color: '#fff', depthColor: '#662800' });
  },

  'mixed-emotions'(ctx, t, p) {
    drawStageBackdrop(ctx, 'studio', t);
    // Swirling blender bowl
    drawRoundRect(ctx, 330, 120, 300, 265, 40);
    ctx.fillStyle = 'rgba(220,245,255,0.28)';
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    drawRoundRect(ctx, 360, 385, 240, 88, 16);
    ctx.fillStyle = '#d93829';
    ctx.fill();
    const faces = ['😂', '😢', '😡', '😍'];
    faces.forEach((f, i) => {
      const a = t * 3.8 + i * (Math.PI / 2);
      drawEmoji(ctx, f, 480 + Math.cos(a) * 85, 250 + Math.sin(a) * 65, 76);
    });
    void p;
  },

  'round-of-applause'(ctx, t, p) {
    drawStageBackdrop(ctx, 'studio', t);
    const count = 8;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + t * 0.9;
      drawEmoji(ctx, '👏', 480 + Math.cos(a) * 165, 270 + Math.sin(a) * 145, 78, { scale: 0.9 + Math.sin(t * 9 + i) * 0.12 });
    }
    void p;
  },

  'throw-in-the-towel'(ctx, t, p) {
    drawStageBackdrop(ctx, 'studio', t);
    // Boxing ring ropes
    ctx.fillStyle = '#2d4b8c';
    ctx.fillRect(200, 325, 560, 165);
    [220, 270, 320].forEach((ry, i) => {
      ctx.strokeStyle = i === 1 ? '#fff' : '#e63946';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(200, ry);
      ctx.lineTo(760, ry);
      ctx.stroke();
    });
    // Towel flying in an arc
    const u = (t * 0.7) % 1;
    const tx = 140 + u * 430;
    const ty = 260 - Math.sin(u * Math.PI) * 190;
    drawEmoji(ctx, '🏳️', tx, ty, 125, { rotation: u * 4 });
    drawEmoji(ctx, '🥊', 620, 355, 92);
    void p;
  },

  'a-walk-in-the-park'(ctx, t, p) {
    drawStageBackdrop(ctx, 'grass', t);
    drawTree(ctx, 165, 250, 1.25);
    drawTree(ctx, 795, 250, 1.25);
    drawEmoji(ctx, '🌻', 260, 420, 68);
    drawEmoji(ctx, '🌷', 705, 425, 68);
    const wx = 290 + ((t * 75) % 380);
    drawChippy(ctx, wx, 330, { scale: 0.95, mood: 'happy', walk: t * 0.9, t });
    void p;
  },

  'second-wind'(ctx, t, p) {
    drawStageBackdrop(ctx, 'sky', t);
    draw3DBlockText(ctx, '2nd', 480, 270, { size: 175, color: '#ff5268', depthColor: '#6b0c1a', scale: easeOutBack(seg(p, 0.1, 0.5)) });
    drawEmoji(ctx, '💨', 240 + Math.sin(t * 5) * 18, 225, 130);
    drawEmoji(ctx, '💨', 725 + Math.cos(t * 5) * 18, 315, 130);
  },

  'the-icing-on-the-cake'(ctx, t, p) {
    drawStageBackdrop(ctx, 'warm', t);
    drawEmoji(ctx, '🎂', 480, 330, 230);
    // Swirled glossy pink icing crown dropping smoothly on top
    const drop = Math.sin(t * 2) * 12;
    drawEmoji(ctx, '🧁', 480, 145 + drop, 118, { alpha: seg(p, 0.25, 0.7) });
    drawArrow(ctx, 645, 135, 555, 195, '#fff', 10);
  },

  'a-weight-off-your-shoulders'(ctx, t, p) {
    drawStageBackdrop(ctx, 'studio', t);
    drawChippy(ctx, 480, 355, { scale: 1.0, mood: 'cheering', t });
    const lift = ((t * 60) % 95) + 25;
    drawEmoji(ctx, '🏋️', 480, 190 - lift * 0.65, 145, { alpha: seg(p, 0.2, 0.7) });
    draw3DBlockText(ctx, '100 LB', 480, 115 - lift * 0.45, { size: 42, color: '#ffd94d', depthColor: '#5c3100' });
  },

  'head-in-the-clouds'(ctx, t, p) {
    drawStageBackdrop(ctx, 'sky', t);
    drawCloud(ctx, 350, 290, 1.55);
    drawCloud(ctx, 610, 295, 1.55);
    drawEmoji(ctx, '🤔', 480, 170 + Math.sin(t * 2.5) * 8, 155, { scale: easeOutBack(seg(p, 0.15, 0.55)) });
    drawCloud(ctx, 480, 335, 1.7);
    drawEmoji(ctx, '👖', 480, 445, 110);
  },

  'keep-your-eyes-peeled'(ctx, t, p) {
    drawStageBackdrop(ctx, 'warm', t);
    drawEmoji(ctx, '👀', 480, 240, 230, { scale: easeOutBack(seg(p, 0.1, 0.5)) });
    drawEmoji(ctx, '🍌', 320, 335 + Math.sin(t * 3) * 8, 125, { rotation: -0.55 });
    drawEmoji(ctx, '🍌', 640, 335 + Math.cos(t * 3) * 8, 125, { rotation: 0.55, scaleX: -1 });
  },

  'cross-that-bridge-when-we-come-to-it'(ctx, t, p) {
    drawStageBackdrop(ctx, 'grass', t);
    drawWaterWaves(ctx, 390, t, '#1f9cff');
    // Arched wooden bridge
    ctx.strokeStyle = '#995c24';
    ctx.lineWidth = 26;
    ctx.beginPath();
    ctx.arc(480, 465, 220, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
    drawChippy(ctx, 185 + ((t * 60) % 210), 330, { scale: 0.85, mood: 'happy', walk: t, t });
    drawArrow(ctx, 295, 235, 470, 215, '#ffdf4d', 12);
    void p;
  },

  'no-pain-no-gain'(ctx, t, p) {
    drawStageBackdrop(ctx, 'studio', t);
    draw3DBlockText(ctx, 'PAIN', 310, 270, { size: 92, color: '#fff', depthColor: '#4f0c14' });
    drawRedProhibition(ctx, 310, 270, 118, seg(p, 0.2, 0.55));
    draw3DBlockText(ctx, 'GAIN', 650, 270, { size: 92, color: '#fff', depthColor: '#4f0c14' });
    drawRedProhibition(ctx, 650, 270, 118, seg(p, 0.45, 0.8));
    drawEmoji(ctx, '💪', 480, 115 + Math.sin(t * 3) * 6, 86);
  },

  // ---------------- 12 ADDITIONAL MULTI-ZONE BONUS PUZZLES ----------------

  'pigs-might-fly'(ctx, t) {
    drawStageBackdrop(ctx, 'sky', t);
    drawCloud(ctx, 180 + Math.sin(t * 0.6) * 20, 110, 1.3);
    drawCloud(ctx, 790 + Math.cos(t * 0.5) * 20, 125, 1.3);
    drawCloud(ctx, 480, 310, 1.5);
    // Farmyard along bottom tiles
    ctx.fillStyle = '#47ad50';
    ctx.fillRect(0, 415, STAGE_W, 125);
    drawEmoji(ctx, '🛖', 135, 415, 115);
    drawTree(ctx, 845, 310, 1.0, '#2e9c46');
    drawChippy(ctx, 480, 435, { scale: 0.72, mood: 'shocked', t });
    // Flying winged pigs soaring across upper and middle tiles
    const flyers = [
      { x: 240, y: 185, sp: 0.9, off: 0 },
      { x: 495, y: 145, sp: 1.1, off: 1.4 },
      { x: 745, y: 235, sp: 1.0, off: 2.6 },
    ];
    flyers.forEach((f) => {
      const fx = f.x + Math.sin(t * f.sp + f.off) * 32;
      const fy = f.y + Math.cos(t * f.sp * 1.3 + f.off) * 18;
      const flap = Math.sin(t * 9 + f.off) * 0.35;
      drawEmoji(ctx, '🪽', fx - 52, fy - 12, 68, { rotation: -0.25 + flap, scaleX: -1 });
      drawEmoji(ctx, '🪽', fx + 52, fy - 12, 68, { rotation: 0.25 - flap });
      drawEmoji(ctx, '🐷', fx, fy, 108);
    });
  },

  'fish-out-of-water'(ctx, t) {
    drawStageBackdrop(ctx, 'grass', t);
    // Water pool along left & bottom-left edge
    ctx.fillStyle = '#1888e8';
    ctx.fillRect(0, 390, 320, 150);
    drawWaterWaves(ctx, 390, t, '#249bff');
    // Cover right half with dry grass & park props so contrast is obvious across tiles
    ctx.fillStyle = '#4cb859';
    ctx.fillRect(300, 340, 660, 200);
    drawTree(ctx, 835, 220, 1.25, '#2b9c43');
    drawEmoji(ctx, '🌻', 760, 420, 74);
    drawEmoji(ctx, '🪨', 370, 435, 72);
    // Giant flopping goldfish stranded high on dry grass
    const hop = Math.abs(Math.sin(t * 5)) * 28;
    drawEmoji(ctx, '🐠', 565, 320 - hop, 190, { rotation: Math.sin(t * 7) * 0.25 });
    drawEmoji(ctx, '💦', 455, 265 - hop * 0.5, 58);
    drawEmoji(ctx, '💦', 680, 265 - hop * 0.5, 58, { scaleX: -1 });
    drawArrow(ctx, 435, 355, 225, 420, '#ffdf40', 12);
    drawChippy(ctx, 180, 330, { scale: 0.72, mood: 'shocked', t });
  },

  'storm-in-a-teacup'(ctx, t) {
    drawStageBackdrop(ctx, 'room', t);
    // Cozy tabletop & café corner clues in outer tiles
    ctx.fillStyle = '#6e4220';
    ctx.fillRect(0, 425, STAGE_W, 115);
    drawEmoji(ctx, '🍪', 135, 415, 92);
    drawEmoji(ctx, '🥄', 825, 410, 115, { rotation: -0.35 });
    drawEmoji(ctx, '🖼️', 130, 120, 82);
    // Giant porcelain teacup filling center/bottom
    ctx.save();
    ctx.strokeStyle = '#dbeafe';
    ctx.lineWidth = 26;
    ctx.beginPath();
    ctx.arc(685, 305, 78, -Math.PI * 0.45, Math.PI * 0.48);
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#93c5fd';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(260, 200);
    ctx.lineTo(700, 200);
    ctx.quadraticCurveTo(675, 455, 480, 455);
    ctx.quadraticCurveTo(285, 455, 260, 200);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Swirling water surface inside rim
    ctx.fillStyle = '#1e7bd6';
    ctx.beginPath();
    ctx.ellipse(480, 210, 205, 36, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // Raging storm brewing right inside/above the cup!
    drawCloud(ctx, 385, 110, 1.35, null, true);
    drawCloud(ctx, 560, 96, 1.45, null, true);
    drawEmoji(ctx, '⚡', 415, 185, 76, { alpha: 0.45 + 0.55 * Math.abs(Math.sin(t * 7)) });
    drawEmoji(ctx, '⚡', 555, 178, 70, { alpha: 0.45 + 0.55 * Math.abs(Math.cos(t * 7)) });
    drawEmoji(ctx, '🌊', 480, 232, 92, { rotation: Math.sin(t * 4) * 0.1 });
  },

  'needle-in-a-haystack'(ctx, t) {
    drawStageBackdrop(ctx, 'sky', t);
    ctx.fillStyle = '#48a84a';
    ctx.fillRect(0, 395, STAGE_W, 145);
    drawEmoji(ctx, '🚜', 140, 365, 118);
    drawEmoji(ctx, '🌻', 835, 390, 92);
    drawCloud(ctx, 200, 95, 1.15);
    drawCloud(ctx, 790, 105, 1.2);
    // Massive golden haystack spanning center 6 tiles
    ctx.fillStyle = '#eab308';
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(190, 445);
    ctx.quadraticCurveTo(480, 10, 770, 445);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Straw texture lines
    ctx.strokeStyle = '#a16207';
    ctx.lineWidth = 4;
    for (let i = 0; i < 24; i++) {
      const sx = 280 + ((i * 73) % 400);
      const sy = 210 + ((i * 47) % 210);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + (i % 2 === 0 ? 32 : -28), sy + 14);
      ctx.stroke();
    }
    // Tiny glinting needle peeking out + Chippy searching with magnifying glass
    const glint = 0.7 + 0.3 * Math.sin(t * 6);
    drawEmoji(ctx, '🪡', 540, 235, 92, { rotation: 0.45, scale: glint });
    drawEmoji(ctx, '✨', 555, 205, 54, { alpha: glint });
    drawChippy(ctx, 240, 415, { scale: 0.75, mood: 'thinking', t });
    drawEmoji(ctx, '🔍', 330 + Math.sin(t * 2) * 18, 345 + Math.cos(t * 2) * 10, 86);
  },

  'skeleton-in-the-closet'(ctx, t) {
    drawStageBackdrop(ctx, 'room', t);
    ctx.fillStyle = '#6f4221';
    ctx.fillRect(0, 430, STAGE_W, 110);
    // Side bedroom props for outer tiles
    drawEmoji(ctx, '🛏️', 120, 395, 130);
    drawEmoji(ctx, '🪴', 845, 395, 100);
    drawEmoji(ctx, '🖼️', 135, 125, 86);
    // Big wooden closet cabinet in center with swung-open doors
    drawRoundRect(ctx, 290, 55, 380, 400, 14);
    ctx.fillStyle = '#1d1424';
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#7c4a21';
    ctx.stroke();
    // Open left & right wardrobe doors
    ctx.fillStyle = '#9e6231';
    ctx.fillRect(195, 60, 98, 390);
    ctx.fillRect(667, 60, 98, 390);
    ctx.strokeRect(195, 60, 98, 390);
    ctx.strokeRect(667, 60, 98, 390);
    // Hanging shirts & coat rack inside
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(300, 120);
    ctx.lineTo(660, 120);
    ctx.stroke();
    drawEmoji(ctx, '👔', 360, 185, 92);
    drawEmoji(ctx, '🧥', 600, 190, 98);
    // Grinning skeleton popping out waving!
    drawEmoji(ctx, '💀', 480, 215 + Math.sin(t * 3) * 8, 170);
    drawEmoji(ctx, '🦴', 420, 345, 76, { rotation: -0.5 });
    drawEmoji(ctx, '🦴', 540, 345, 76, { rotation: 0.5 });
  },

  'bull-in-a-china-shop'(ctx, t) {
    drawStageBackdrop(ctx, 'warm', t);
    // Shelves with delicate china across top & side tiles
    ctx.fillStyle = '#8b4513';
    ctx.fillRect(40, 165, 880, 16);
    ctx.fillRect(40, 305, 880, 16);
    const wares = [
      ['🫖', 135, 118], ['🍵', 265, 122], ['🍽️', 410, 118], ['🏺', 585, 118], ['🍵', 735, 122], ['🫖', 845, 118],
      ['🍽️', 135, 258], ['🏺', 825, 258],
    ];
    wares.forEach(([e, x, y], idx) => {
      drawEmoji(ctx, e, x, y + Math.sin(t * 5 + idx) * 6, 86, { rotation: Math.sin(t * 3 + idx) * 0.2 });
    });
    drawSignpost(ctx, 130, 385, 'CHINA', '#fff7df', '#7c2d12');
    // Charging bull in middle with dust & crash icons
    const bx = 465 + Math.sin(t * 3.5) * 45;
    drawEmoji(ctx, '🐂', bx, 355, 240);
    drawEmoji(ctx, '💥', 310, 345, 88, { scale: 0.9 + Math.abs(Math.sin(t * 6)) * 0.25 });
    drawEmoji(ctx, '💥', 660, 245, 88, { scale: 0.9 + Math.abs(Math.cos(t * 6)) * 0.25 });
    drawEmoji(ctx, '💨', 740, 415, 76);
  },

  'birds-of-a-feather-flock-together'(ctx, t) {
    drawStageBackdrop(ctx, 'sky', t);
    drawCloud(ctx, 170, 95, 1.3);
    drawCloud(ctx, 795, 115, 1.3);
    drawCloud(ctx, 480, 430, 1.7);
    // Giant unifying feather across the middle
    drawEmoji(ctx, '🪶', 480, 275 + Math.sin(t * 2) * 8, 175, { rotation: -0.25 });
    // Matching birds flying together in tight V-formation across all 9 zones
    const flock = [
      [480, 115], [320, 175], [640, 175], [165, 245], [795, 245], [270, 385], [690, 385],
    ];
    flock.forEach(([x, y], i) => {
      drawEmoji(ctx, '🐦', x + Math.sin(t * 2.5 + i * 0.6) * 14, y + Math.cos(t * 3 + i * 0.5) * 10, 94);
    });
  },

  'dont-put-all-your-eggs-in-one-basket'(ctx, t) {
    drawStageBackdrop(ctx, 'grass', t);
    // Three wicker baskets across bottom row: left & right empty, center overflowing
    drawEmoji(ctx, '🧺', 180, 395, 150);
    drawEmoji(ctx, '🧺', 780, 395, 150);
    draw3DBlockText(ctx, 'EMPTY', 180, 478, { size: 34, color: '#fff', depthColor: '#1b3d1e', depth: 3 });
    draw3DBlockText(ctx, 'EMPTY', 780, 478, { size: 34, color: '#fff', depthColor: '#1b3d1e', depth: 3 });
    // Center overflowing mound of eggs
    const eggs = [
      [420, 260], [480, 235], [540, 260], [390, 315], [450, 305], [510, 305], [570, 315], [480, 170],
    ];
    eggs.forEach(([ex, ey], i) => {
      drawEmoji(ctx, '🥚', ex, ey + Math.sin(t * 3 + i) * 4, 82);
    });
    drawEmoji(ctx, '🧺', 480, 395, 175);
    // Giant red prohibition slash
    drawRedProhibition(ctx, 480, 295, 185, 0.9);
    drawChippy(ctx, 130, 195, { scale: 0.72, mood: 'shocked', t });
  },

  'every-cloud-has-a-silver-lining'(ctx, t) {
    drawStageBackdrop(ctx, 'night', t);
    const clouds = [
      { x: 205, y: 155, s: 1.3 },
      { x: 755, y: 165, s: 1.25 },
      { x: 480, y: 315, s: 1.9 },
    ];
    clouds.forEach((c, i) => {
      // Gleaming silver outer glow ring behind each dark storm cloud
      ctx.save();
      ctx.translate(c.x, c.y + Math.sin(t * 1.8 + i) * 6);
      ctx.scale(c.s * 1.12, c.s * 1.12);
      ctx.fillStyle = '#e5e7eb';
      ctx.beginPath();
      ctx.arc(-44, 8, 35, 0, Math.PI * 2);
      ctx.arc(-12, -16, 45, 0, Math.PI * 2);
      ctx.arc(30, -8, 39, 0, Math.PI * 2);
      ctx.arc(54, 14, 29, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-55, 8, 114, 34);
      ctx.restore();
      drawCloud(ctx, c.x, c.y + Math.sin(t * 1.8 + i) * 6, c.s, null, true);
    });
    drawEmoji(ctx, '✨', 320, 240, 68, { scale: 0.9 + Math.sin(t * 5) * 0.18 });
    drawEmoji(ctx, '✨', 645, 250, 68, { scale: 0.9 + Math.cos(t * 5) * 0.18 });
    drawEmoji(ctx, '✨', 480, 195, 68, { scale: 0.9 + Math.sin(t * 4 + 1) * 0.18 });
    drawEmoji(ctx, '🌧️', 205, 275, 78);
    drawEmoji(ctx, '🌧️', 755, 285, 78);
  },

  'burn-your-bridges'(ctx, t) {
    drawStageBackdrop(ctx, 'night', t);
    drawWaterWaves(ctx, 405, t, '#1864ab');
    // Left and right grassy river banks
    ctx.fillStyle = '#2b7a3d';
    ctx.fillRect(0, 345, 215, 195);
    ctx.fillRect(745, 345, 215, 195);
    // Wooden arched bridge across center tiles
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 36;
    ctx.beginPath();
    ctx.moveTo(160, 365);
    ctx.quadraticCurveTo(480, 200, 800, 365);
    ctx.stroke();
    // Blazing flames all across the bridge!
    [250, 365, 480, 595, 710].forEach((fx, i) => {
      const fy = 265 + Math.abs(fx - 480) * 0.25;
      drawFlame(ctx, fx, fy, 1.35 + (i % 2) * 0.25, t + i * 0.7);
    });
    drawChippy(ctx, 110, 285, { scale: 0.78, mood: 'shocked', t });
    drawEmoji(ctx, '🔥', 480, 110, 92, { alpha: 0.85 });
  },

  'ace-up-your-sleeve'(ctx, t) {
    drawStageBackdrop(ctx, 'studio', t);
    // Magician top hat & wand on outer tiles for context
    drawEmoji(ctx, '🎩', 165, 145, 110);
    drawEmoji(ctx, '✨', 805, 120, 84);
    drawEmoji(ctx, '🪄', 785, 385, 110, { rotation: -0.4 });
    // Giant horizontal suit jacket sleeve spanning left/center
    drawRoundRect(ctx, 40, 195, 515, 155, 42);
    ctx.fillStyle = '#1e293b';
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#475569';
    ctx.stroke();
    // White shirt cuff
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(520, 205, 58, 135);
    drawEmoji(ctx, '🤚', 640, 275, 125, { rotation: 1.55 });
    // Ace of Spades card sliding out smoothly!
    const slide = Math.sin(t * 2.2) * 28;
    drawRoundRect(ctx, 425 + slide, 125, 150, 210, 16);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#ffd94d';
    ctx.stroke();
    draw3DBlockText(ctx, 'A', 462 + slide, 168, { size: 46, color: '#111', depthColor: '#cbd5e1', strokeColor: '#fff', depth: 1 });
    drawEmoji(ctx, '♠️', 500 + slide, 240, 82);
  },

  'cat-among-the-pigeons'(ctx, t) {
    drawStageBackdrop(ctx, 'sky', t);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(0, 415, STAGE_W, 125);
    drawEmoji(ctx, '⛲', 825, 345, 120);
    drawEmoji(ctx, '🏛️', 120, 145, 108);
    // Scattering pigeons across all outer tiles
    const birds = [
      [180, 175], [340, 125], [640, 120], [800, 185], [160, 355], [705, 345], [310, 395],
    ];
    birds.forEach(([x, y], i) => {
      const jit = Math.sin(t * 4 + i * 1.1) * 18;
      drawEmoji(ctx, '🕊️', x + jit, y - Math.abs(jit) * 0.5, 92, { scaleX: x > 480 ? 1 : -1 });
    });
    // Cheeky pouncing cat right in the middle!
    const pounce = Math.abs(Math.sin(t * 3.5)) * 32;
    drawEmoji(ctx, '🐈', 480, 275 - pounce, 175, { rotation: Math.sin(t * 4) * 0.12 });
    drawEmoji(ctx, '💥', 480, 175 - pounce, 68);
  },

  // ---------------- 24 ADDITIONAL STARTER CATCHPHRASES ----------------

  'bite-the-bullet'(ctx, t, p) {
    drawStageBackdrop(ctx, 'studio', t);
    const chomp = Math.abs(Math.sin(t * 4.5)) * 22;
    // Silver/gold cartoon bullet
    drawRoundRect(ctx, 290, 232, 300, 76, 36);
    ctx.fillStyle = '#facc15';
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#78350f';
    ctx.stroke();
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(288, 232, 85, 76);
    drawEmoji(ctx, '😬', 480, 165 + chomp, 155, { scale: easeOutBack(seg(p, 0.15, 0.6)) });
    drawEmoji(ctx, '💥', 660, 270, 88, { alpha: seg(p, 0.45, 0.9) });
  },

  'cost-an-arm-and-a-leg'(ctx, t, p) {
    drawStageBackdrop(ctx, 'mint', t);
    drawEmoji(ctx, '🏷️', 480, 130, 135, { scale: easeOutBack(seg(p, 0, 0.4)) });
    draw3DBlockText(ctx, '$$$', 480, 130, { size: 46, color: '#22c55e', depthColor: '#052e16', alpha: seg(p, 0.15, 0.5) });
    const swing = Math.sin(t * 2.5) * 0.08;
    drawEmoji(ctx, '💪', 340, 325, 165, { rotation: swing, scale: easeOutBack(seg(p, 0.25, 0.65)) });
    draw3DBlockText(ctx, '+', 480, 325, { size: 88, color: '#fff', depthColor: '#064e3b' });
    drawEmoji(ctx, '🦵', 625, 325, 165, { rotation: -swing, scale: easeOutBack(seg(p, 0.4, 0.85)) });
  },

  'pulling-your-leg'(ctx, t, p) {
    drawStageBackdrop(ctx, 'warm', t);
    const tug = Math.sin(t * 6) * 18;
    drawChippy(ctx, 290 - tug * 0.4, 295, { scale: 1.05, mood: 'cheering', t });
    drawEmoji(ctx, '🦵', 595 + tug * 0.5, 295, 195, { rotation: 0.45, scale: easeOutBack(seg(p, 0.2, 0.65)) });
    drawArrow(ctx, 495, 235, 395, 235, '#fff', 10);
  },

  'zip-your-lip'(ctx, t, p) {
    drawStageBackdrop(ctx, 'studio', t);
    drawEmoji(ctx, '👄', 480, 270, 250, { scale: easeOutBack(seg(p, 0, 0.45)) });
    const zProg = seg(p, 0.25, 0.8);
    drawEmoji(ctx, '🤐', 480, 120, 96, { alpha: zProg });
    // Zipper track across lips
    ctx.strokeStyle = '#ffd94d';
    ctx.lineWidth = 10;
    ctx.setLineDash([12, 10]);
    ctx.beginPath();
    ctx.moveTo(315, 272);
    ctx.lineTo(315 + 330 * zProg, 272);
    ctx.stroke();
    ctx.setLineDash([]);
  },

  'eat-your-words'(ctx, t, p) {
    drawStageBackdrop(ctx, 'warm', t);
    drawEmoji(ctx, '🍽️', 480, 315, 270);
    draw3DBlockText(ctx, 'WORDS', 480, 285 + Math.sin(t * 3) * 8, {
      size: 72,
      color: '#ffd94d',
      depthColor: '#7c2d12',
      scale: easeOutBack(seg(p, 0.2, 0.65)),
    });
    drawEmoji(ctx, '😋', 480, 120, 108, { alpha: seg(p, 0.45, 0.9) });
  },

  'fly-off-the-handle'(ctx, t, p) {
    drawStageBackdrop(ctx, 'sky', t);
    // Wooden handle angled across bottom-left
    ctx.save();
    ctx.translate(310, 365);
    ctx.rotate(-0.45);
    drawRoundRect(ctx, -180, -24, 340, 48, 16);
    ctx.fillStyle = '#92400e';
    ctx.fill();
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.restore();
    // Buzzing fly launching off the end!
    const u = (t * 0.75) % 1;
    drawEmoji(ctx, '🪰', 450 + u * 270, 270 - u * 135, 130, { scale: easeOutBack(seg(p, 0.2, 0.65)) });
    drawArrow(ctx, 435, 290, 625, 195, '#ffdf40', 10);
  },

  'get-out-of-hand'(ctx, t, p) {
    drawStageBackdrop(ctx, 'studio', t);
    drawEmoji(ctx, '✋', 370, 315, 240, { scale: easeOutBack(seg(p, 0, 0.45)) });
    const leap = Math.abs(Math.sin(t * 3.5)) * 26;
    draw3DBlockText(ctx, 'GET', 610, 195 - leap, {
      size: 112,
      color: '#ffdf40',
      depthColor: '#7c2d12',
      scale: easeOutBack(seg(p, 0.25, 0.7)),
    });
    drawArrow(ctx, 465, 245, 560, 195, '#38e2ff', 10);
  },

  'in-hot-water'(ctx, t, p) {
    drawStageBackdrop(ctx, 'ocean', t);
    drawFlame(ctx, 370, 455, 1.15, t);
    drawFlame(ctx, 480, 460, 1.25, t + 0.5);
    drawFlame(ctx, 590, 455, 1.15, t + 1.0);
    // Big steaming pot
    drawRoundRect(ctx, 290, 270, 380, 175, 28);
    ctx.fillStyle = '#334155';
    ctx.fill();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 6;
    ctx.stroke();
    drawChippy(ctx, 480, 235, { scale: 0.95 * easeOutBack(seg(p, 0.15, 0.6)), mood: 'shocked', t });
    drawEmoji(ctx, '♨️', 350, 185, 76);
    drawEmoji(ctx, '♨️', 610, 185, 76);
  },

  'kick-the-bucket'(ctx, t, p) {
    drawStageBackdrop(ctx, 'grass', t);
    const kick = Math.abs(Math.sin(t * 3.5));
    drawEmoji(ctx, '👟', 295 + kick * 55, 325, 145, { rotation: -0.35 + kick * 0.4 });
    drawEmoji(ctx, '🪣', 540 + kick * 120, 290 - kick * 85, 155, {
      rotation: kick * 1.4,
      scale: easeOutBack(seg(p, 0.2, 0.6)),
    });
    drawEmoji(ctx, '💥', 450, 310, 82, { alpha: kick > 0.65 ? 1 : 0.2 });
  },

  'kill-two-birds-with-one-stone'(ctx, t, p) {
    drawStageBackdrop(ctx, 'sky', t);
    drawEmoji(ctx, '🐦', 330, 195 + Math.sin(t * 4) * 10, 130, { scale: easeOutBack(seg(p, 0, 0.4)) });
    drawEmoji(ctx, '🐦', 630, 195 + Math.cos(t * 4) * 10, 130, { scale: easeOutBack(seg(p, 0.15, 0.55)), scaleX: -1 });
    const u = (t * 0.9) % 1;
    const rx = 140 + u * 680;
    const ry = 355 - Math.sin(u * Math.PI) * 175;
    drawEmoji(ctx, '🪨', rx, ry, 96, { rotation: t * 5, alpha: seg(p, 0.3, 0.7) });
    draw3DBlockText(ctx, '1 STONE', 480, 425, { size: 46, color: '#fff', depthColor: '#0c2f7a' });
  },

  'miss-the-boat'(ctx, t, p) {
    drawStageBackdrop(ctx, 'sunset', t);
    drawWaterWaves(ctx, 370, t, '#0e6fb3');
    // Pier on left
    ctx.fillStyle = '#78350f';
    ctx.fillRect(0, 330, 285, 44);
    drawChippy(ctx, 185, 250, { scale: 0.9 * easeOutBack(seg(p, 0, 0.45)), mood: 'shocked', armWave: 0.9, t });
    // Ship sailing further away to right
    const sx = 540 + ((t * 65) % 240);
    drawEmoji(ctx, '🚢', sx, 310 + Math.sin(t * 3) * 8, 175);
    drawEmoji(ctx, '💨', sx - 115, 345, 72);
  },

  'in-a-nutshell'(ctx, t, p) {
    drawStageBackdrop(ctx, 'warm', t);
    // Giant open walnut/peanut shell frame
    ctx.fillStyle = '#b45309';
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.ellipse(480, 275, 235, 165, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.ellipse(480, 275, 195, 128, 0, 0, Math.PI * 2);
    ctx.fill();
    drawChippy(ctx, 480, 280, { scale: 0.92 * easeOutBack(seg(p, 0.25, 0.7)), mood: 'happy', t });
    drawEmoji(ctx, '🥜', 195, 145, 86);
  },

  'on-thin-ice'(ctx, t, p) {
    drawStageBackdrop(ctx, 'ocean', t);
    // Paper-thin cracking sheet of ice
    drawIceBlock(ctx, 480, 370, 620, 36, 0.92);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(420, 355);
    ctx.lineTo(445, 385);
    ctx.lineTo(495, 360);
    ctx.lineTo(525, 386);
    ctx.stroke();
    drawChippy(ctx, 480 + Math.sin(t * 3) * 28, 255, { scale: 0.95 * easeOutBack(seg(p, 0.15, 0.55)), mood: 'shocked', t });
    draw3DBlockText(ctx, 'CRACK!', 690, 225, { size: 46, color: '#fff', depthColor: '#0e3c6b', alpha: seg(p, 0.4, 0.8) });
  },

  'play-it-by-ear'(ctx, t, p) {
    drawStageBackdrop(ctx, 'studio', t);
    // Piano keys across lower center
    drawEmoji(ctx, '🎹', 480, 355, 250);
    const bounce = Math.abs(Math.sin(t * 5)) * 22;
    drawEmoji(ctx, '👂', 480, 175 - bounce, 165, { scale: easeOutBack(seg(p, 0.2, 0.65)) });
    drawEmoji(ctx, '🎵', 310, 155 + Math.sin(t * 3) * 14, 72);
    drawEmoji(ctx, '🎶', 655, 145 + Math.cos(t * 3) * 14, 72);
  },

  'put-your-foot-in-it'(ctx, t, p) {
    drawStageBackdrop(ctx, 'studio', t);
    draw3DBlockText(ctx, 'IT', 480, 355, { size: 220, color: '#ffd94d', depthColor: '#7c2d12', scale: easeOutBack(seg(p, 0, 0.4)) });
    const stomp = Math.abs(Math.sin(t * 3.5)) * 35;
    drawEmoji(ctx, '🦶', 480, 185 + stomp, 165, { scale: easeOutBack(seg(p, 0.25, 0.65)) });
  },

  'rock-the-boat'(ctx, t, p) {
    drawStageBackdrop(ctx, 'ocean', t);
    const tilt = Math.sin(t * 4) * 0.34;
    drawEmoji(ctx, '⛵', 480, 285, 235, { rotation: tilt, scale: easeOutBack(seg(p, 0.1, 0.5)) });
    drawWaterWaves(ctx, 375, t, '#0c68c4');
    drawArrow(ctx, 255, 215, 210, 285, '#ffdf40', 10);
    drawArrow(ctx, 705, 215, 750, 285, '#ffdf40', 10);
  },

  'saved-by-the-bell'(ctx, t, p) {
    drawStageBackdrop(ctx, 'studio', t);
    const swing = Math.sin(t * 8) * 0.22;
    drawEmoji(ctx, '🔔', 480, 165, 180, { rotation: swing, scale: easeOutBack(seg(p, 0, 0.45)) });
    drawChippy(ctx, 480, 365, { scale: 0.9 * easeOutBack(seg(p, 0.25, 0.65)), mood: 'cheering', t });
    draw3DBlockText(ctx, 'PHEW!', 720, 280, { size: 50, color: '#7dffb0', depthColor: '#064e3b', alpha: seg(p, 0.45, 0.9) });
  },

  'sit-on-the-fence'(ctx, t, p) {
    drawStageBackdrop(ctx, 'grass', t);
    // Wooden fence across center
    ctx.fillStyle = '#92400e';
    ctx.fillRect(100, 315, 760, 28);
    ctx.fillRect(100, 395, 760, 28);
    for (let x = 150; x <= 810; x += 110) {
      ctx.fillRect(x, 285, 26, 175);
    }
    drawSignpost(ctx, 175, 195, 'YES', '#dcfce7', '#166534');
    drawSignpost(ctx, 785, 195, 'NO', '#fee2e2', '#991b1b');
    drawChippy(ctx, 480, 230, { scale: 0.92 * easeOutBack(seg(p, 0.2, 0.65)), mood: 'thinking', t });
  },

  'steal-your-thunder'(ctx, t, p) {
    drawStageBackdrop(ctx, 'night', t);
    // Left side: shocked Chippy with "YOURS" sign reaching after the stolen thundercloud
    drawChippy(ctx, 185, 355, { scale: 0.92, mood: 'shocked', armWave: 0.7, t });
    drawSignpost(ctx, 175, 195, 'YOURS', '#fef08a', '#7c2d12');

    // Sneaky masked burglar running right with booming thundercloud + lightning!
    const run = Math.sin(t * 2.2) * 32;
    const bx = 595 + run;
    const by = 325;
    const enter = 0.8 + 0.2 * easeOutBack(seg(p, 0, 0.45));
    ctx.save();
    ctx.translate(bx, by);
    ctx.scale(enter, enter);
    // Cape / body
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 5;
    drawRoundRect(ctx, -46, -24, 92, 110, 26);
    ctx.fill();
    ctx.stroke();
    // Burglar head + bandit mask + beanie
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.arc(0, -58, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#0f172a';
    drawRoundRect(ctx, -38, -74, 76, 26, 12);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-15, -61, 6, 0, Math.PI * 2);
    ctx.arc(15, -61, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(0, -82, 42, Math.PI, 0);
    ctx.fill();
    ctx.restore();

    // Stolen dark thundercloud above burglar + bold vector lightning bolt
    const cx = bx - 30;
    const cy = 148 + Math.sin(t * 4) * 5;
    drawCloud(ctx, cx, cy, 1.45, null, true);

    // Concentric booming thunder soundwaves radiating outward!
    const pulse = (t * 2.4) % 1;
    ctx.save();
    ctx.strokeStyle = '#38e2ff';
    ctx.lineWidth = 7;
    for (let i = 0; i < 3; i++) {
      const k = (pulse + i * 0.33) % 1;
      ctx.globalAlpha = (1 - k) * 0.85;
      ctx.beginPath();
      ctx.arc(cx + 55, cy + 5, 45 + k * 95, -0.7, 0.7);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx - 55, cy + 5, 45 + k * 95, Math.PI - 0.7, Math.PI + 0.7);
      ctx.stroke();
    }
    ctx.restore();

    // Jagged crackling vector lightning bolt below the cloud
    ctx.save();
    ctx.fillStyle = '#fde047';
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(cx + 12, cy + 28);
    ctx.lineTo(cx - 28, cy + 96);
    ctx.lineTo(cx + 6, cy + 96);
    ctx.lineTo(cx - 22, cy + 165);
    ctx.lineTo(cx + 46, cy + 78);
    ctx.lineTo(cx + 10, cy + 78);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Unmistakable thunder boom label + motion arrow
    draw3DBlockText(ctx, 'BOOM!', cx + 150, cy - 18, {
      size: 56,
      color: '#fde047',
      depthColor: '#9a3412',
      scale: 0.94 + Math.sin(t * 9) * 0.08,
      rotation: 0.14,
    });
    drawEmoji(ctx, '🔊', cx + 155, cy + 55, 68);
    drawArrow(ctx, 275, 225, 425, 195, '#ffdf40', 12);
  },

  'straight-from-the-horses-mouth'(ctx, t, p) {
    drawStageBackdrop(ctx, 'grass', t);
    drawEmoji(ctx, '🐴', 295, 275, 235, { scale: easeOutBack(seg(p, 0, 0.45)) });
    const grow = easeOut(seg(p, 0.25, 0.75));
    drawArrow(ctx, 415, 315, 415 + 310 * grow, 315, '#ffdf40', 14);
    drawEmoji(ctx, '💬', 745, 295, 118, { alpha: seg(p, 0.45, 0.9) });
  },

  'sweep-it-under-the-rug'(ctx, t, p) {
    drawStageBackdrop(ctx, 'room', t);
    // Red Persian rug angled up on left
    ctx.save();
    ctx.fillStyle = '#b91c1c';
    ctx.strokeStyle = '#fcd34d';
    ctx.lineWidth = 8;
    drawRoundRect(ctx, 310, 320, 440, 120, 18);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    // Little word IT sliding underneath rug
    const sweep = Math.sin(t * 2.4) * 28;
    draw3DBlockText(ctx, 'IT', 360 + sweep, 405, { size: 68, color: '#fff', depthColor: '#450a0a', alpha: seg(p, 0.2, 0.65) });
    drawEmoji(ctx, '🧹', 210 + sweep, 265, 165, { rotation: 0.4 });
  },

  'taste-of-your-own-medicine'(ctx, t, p) {
    drawStageBackdrop(ctx, 'mint', t);
    drawEmoji(ctx, '🥄', 435, 285, 180, { rotation: -0.2, scale: easeOutBack(seg(p, 0.1, 0.5)) });
    drawEmoji(ctx, '💊', 420, 210, 96, { alpha: seg(p, 0.25, 0.65) });
    draw3DBlockText(ctx, 'YOURS', 420, 115, { size: 50, color: '#ffd94d', depthColor: '#064e3b' });
    drawEmoji(ctx, '😖', 715, 275, 145, { alpha: seg(p, 0.4, 0.85) });
  },

  'through-thick-and-thin'(ctx, t, p) {
    drawStageBackdrop(ctx, 'studio', t);
    draw3DBlockText(ctx, 'THICK', 340, 270, { size: 108, color: '#ffd94d', depthColor: '#7c2d12', depth: 12 });
    draw3DBlockText(ctx, 'THIN', 650, 270, { size: 78, color: '#bae6fd', depthColor: '#0c4a6e', depth: 2, fontWeight: '500' });
    const grow = easeOut(seg(p, 0.2, 0.75));
    drawArrow(ctx, 115, 270, 115 + 730 * grow, 270, '#ff3b5c', 12);
  },

  'turn-a-blind-eye'(ctx, t, p) {
    drawStageBackdrop(ctx, 'studio', t);
    ctx.save();
    ctx.translate(480, 270);
    ctx.rotate(t * 2.2);
    drawEmoji(ctx, '👁️', 0, 0, 220, { scale: easeOutBack(seg(p, 0, 0.45)) });
    drawEmoji(ctx, '🕶️', 0, -5, 175, { alpha: seg(p, 0.25, 0.7) });
    ctx.restore();
    drawEmoji(ctx, '🔄', 725, 155, 86, { alpha: seg(p, 0.4, 0.85) });
  },

  // ---------------- 24 ADDITIONAL SUPER CATCHPHRASES ----------------

  'ants-in-your-pants'(ctx, t, p) {
    drawStageBackdrop(ctx, 'warm', t);
    const jig = Math.sin(t * 22) * 5;
    drawEmoji(ctx, '👖', 480 + jig, 285, 260, { scale: easeOutBack(seg(p, 0.1, 0.5)) });
    for (let i = 0; i < 4; i++) {
      drawEmoji(ctx, '🐜', 415 + (i % 2) * 125 + Math.sin(t * 6 + i) * 16, 225 + Math.floor(i / 2) * 115, 58);
    }
  },

  'backseat-driver'(ctx, t, p) {
    drawStageBackdrop(ctx, 'sky', t);
    drawEmoji(ctx, '🚗', 480, 315, 265, { scale: easeOutBack(seg(p, 0.1, 0.5)) });
    drawEmoji(ctx, '😠', 395, 175, 115);
    drawArrow(ctx, 495, 175, 625, 235, '#ffdf40', 10);
    draw3DBlockText(ctx, 'TURN!', 655, 145, { size: 46, color: '#fff', depthColor: '#7c2d12' });
  },

  'bee-in-your-bonnet'(ctx, t, p) {
    drawStageBackdrop(ctx, 'mint', t);
    drawEmoji(ctx, '👒', 480, 295, 240, { scale: easeOutBack(seg(p, 0.1, 0.5)) });
    const a = t * 4;
    drawEmoji(ctx, '🐝', 480 + Math.cos(a) * 135, 240 + Math.sin(a * 2) * 55, 92);
  },

  'the-big-cheese'(ctx, t, p) {
    drawStageBackdrop(ctx, 'studio', t);
    drawEmoji(ctx, '🧀', 480, 300, 265, { scale: easeOutBack(seg(p, 0.1, 0.5)) });
    drawEmoji(ctx, '👑', 480, 130 + Math.sin(t * 3) * 8, 108);
  },

  'black-sheep'(ctx, t, p) {
    drawStageBackdrop(ctx, 'grass', t);
    drawEmoji(ctx, '🐑', 200, 310, 145);
    drawEmoji(ctx, '🐑', 350, 325, 140);
    drawEmoji(ctx, '🐑', 630, 325, 140);
    drawEmoji(ctx, '🐑', 775, 310, 145);
    drawEmoji(ctx, '🐏', 490, 285 + Math.sin(t * 3) * 8, 185, { scale: easeOutBack(seg(p, 0.15, 0.55)) });
    draw3DBlockText(ctx, 'BLACK', 490, 125, { size: 54, color: '#111827', depthColor: '#fff', strokeColor: '#fff' });
  },

  'blow-your-top'(ctx, t, p) {
    drawStageBackdrop(ctx, 'warm', t);
    const blast = Math.abs(Math.sin(t * 3.5)) * 75;
    drawEmoji(ctx, '😡', 480, 335, 195);
    drawEmoji(ctx, '💨', 480, 200 - blast * 0.6, 125);
    drawEmoji(ctx, '🎩', 480, 150 - blast, 125, { rotation: Math.sin(t * 5) * 0.35, scale: easeOutBack(seg(p, 0.15, 0.55)) });
  },

  'break-a-leg'(ctx, t, p) {
    drawStageBackdrop(ctx, 'night', t);
    drawEmoji(ctx, '🎭', 480, 125, 118);
    const split = Math.abs(Math.sin(t * 3)) * 22;
    drawEmoji(ctx, '🦵', 450 - split, 325, 185, { rotation: -0.25, scale: easeOutBack(seg(p, 0.1, 0.5)) });
    drawEmoji(ctx, '💥', 500, 325, 115);
  },

  'busy-bee'(ctx, t, p) {
    drawStageBackdrop(ctx, 'sky', t);
    drawEmoji(ctx, '🐝', 480 + Math.sin(t * 6) * 45, 255 + Math.cos(t * 5) * 18, 175, { scale: easeOutBack(seg(p, 0.1, 0.5)) });
    drawEmoji(ctx, '💻', 240, 335, 108);
    drawEmoji(ctx, '📞', 725, 325, 108);
    drawClock(ctx, 735, 145, 52, t);
  },

  'cat-nap'(ctx, t, p) {
    drawStageBackdrop(ctx, 'night', t);
    drawEmoji(ctx, '😴', 480, 145, 92);
    drawEmoji(ctx, '🐈', 480, 320, 230, { scale: easeOutBack(seg(p, 0.1, 0.5)) });
    draw3DBlockText(ctx, 'ZZZ', 670, 195 - ((t * 32) % 45), { size: 58, color: '#93c5fd', depthColor: '#1e3a8a' });
  },

  'chicken-out'(ctx, t, p) {
    drawStageBackdrop(ctx, 'studio', t);
    drawSignpost(ctx, 710, 210, 'EXIT →', '#4ade80', '#14532d');
    const rx = 250 + ((t * 165) % 420);
    drawEmoji(ctx, '🐔', rx, 315, 190, { scale: easeOutBack(seg(p, 0.1, 0.5)) });
    drawEmoji(ctx, '💨', rx - 115, 355, 72);
  },

  'clam-up'(ctx, t, p) {
    drawStageBackdrop(ctx, 'ocean', t);
    const rise = ((t * 90) % 165);
    drawEmoji(ctx, '🐚', 430, 370 - rise, 190, { scale: easeOutBack(seg(p, 0.1, 0.5)) });
    drawArrow(ctx, 620, 415, 620, 125, '#ffdf40', 14);
  },

  'cool-as-a-cucumber'(ctx, t, p) {
    drawStageBackdrop(ctx, 'mint', t);
    drawEmoji(ctx, '🥒', 480, 285, 240, { scale: easeOutBack(seg(p, 0.1, 0.5)) });
    drawEmoji(ctx, '🕶️', 480, 250, 140);
    drawEmoji(ctx, '❄️', 250, 165, 86);
    drawEmoji(ctx, '❄️', 710, 365, 86);
  },

  'copycat'(ctx, t, p) {
    drawStageBackdrop(ctx, 'studio', t);
    drawEmoji(ctx, '🖨️', 480, 325, 195);
    drawEmoji(ctx, '🐱', 285, 265 + Math.sin(t * 3) * 10, 145, { scale: easeOutBack(seg(p, 0.1, 0.5)) });
    drawEmoji(ctx, '🐱', 675, 265 + Math.cos(t * 3) * 10, 145, { scale: easeOutBack(seg(p, 0.25, 0.65)) });
    drawArrow(ctx, 385, 265, 575, 265, '#ffdf40', 12);
  },

  'crocodile-tears'(ctx, t, p) {
    drawStageBackdrop(ctx, 'mint', t);
    drawEmoji(ctx, '🐊', 480, 235, 235, { scale: easeOutBack(seg(p, 0.1, 0.5)) });
    for (let i = 0; i < 4; i++) {
      const ty = 295 + ((t * 115 + i * 38) % 165);
      drawEmoji(ctx, '💧', 380 + i * 68, ty, 58);
    }
  },

  'down-to-earth'(ctx, t, p) {
    drawStageBackdrop(ctx, 'space', t);
    const drop = Math.abs(Math.sin(t * 1.4)) * 75;
    drawChippy(ctx, 480, 130 + drop * 0.6, { scale: 0.72, mood: 'happy', helmet: true, t });
    drawArrow(ctx, 620, 115, 620, 285, '#ffdf40', 12);
    drawEmoji(ctx, '🌍', 480, 415, 195, { rotation: t * 0.2 });
    void p;
  },

  'early-bird'(ctx, t, p) {
    drawStageBackdrop(ctx, 'sunset', t);
    drawClock(ctx, 330, 270, 88, t);
    draw3DBlockText(ctx, '5 AM', 330, 425, { size: 46, color: '#fff', depthColor: '#7c2d12' });
    drawEmoji(ctx, '🐦', 630, 275 + Math.sin(t * 4) * 10, 185, { scale: easeOutBack(seg(p, 0.15, 0.55)) });
    drawEmoji(ctx, '☕', 735, 345, 76);
  },

  'eye-candy'(ctx, t, p) {
    drawStageBackdrop(ctx, 'warm', t);
    drawEmoji(ctx, '👀', 480, 195, 200, { scale: easeOutBack(seg(p, 0.1, 0.5)) });
    drawEmoji(ctx, '🍭', 310, 355, 125, { rotation: -0.25 });
    drawEmoji(ctx, '🍬', 480, 380, 120);
    drawEmoji(ctx, '🍫', 650, 355, 125, { rotation: 0.25 });
  },

  'finger-on-the-pulse'(ctx, t, p) {
    drawStageBackdrop(ctx, 'studio', t);
    // Heartbeat ECG line
    ctx.strokeStyle = '#2ee57d';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(120, 325);
    ctx.lineTo(355, 325);
    ctx.lineTo(415, 225);
    ctx.lineTo(480, 415);
    ctx.lineTo(545, 210);
    ctx.lineTo(605, 325);
    ctx.lineTo(840, 325);
    ctx.stroke();
    drawEmoji(ctx, '👇', 480, 165 + Math.abs(Math.sin(t * 5)) * 22, 140, { scale: easeOutBack(seg(p, 0.15, 0.55)) });
  },

  'fly-on-the-wall'(ctx, t, p) {
    drawStageBackdrop(ctx, 'studio', t);
    // Brick wall pattern
    drawRoundRect(ctx, 210, 120, 540, 330, 12);
    ctx.fillStyle = '#b91c1c';
    ctx.fill();
    ctx.strokeStyle = '#fecaca';
    ctx.lineWidth = 4;
    for (let r = 0; r < 5; r++) {
      const y = 120 + r * 66;
      ctx.beginPath();
      ctx.moveTo(210, y);
      ctx.lineTo(750, y);
      ctx.stroke();
      for (let c = (r % 2) * 55; c < 540; c += 110) {
        ctx.beginPath();
        ctx.moveTo(210 + c, y);
        ctx.lineTo(210 + c, y + 66);
        ctx.stroke();
      }
    }
    drawEmoji(ctx, '🪰', 480 + Math.sin(t * 4) * 20, 265 + Math.cos(t * 3) * 14, 130, { scale: easeOutBack(seg(p, 0.15, 0.55)) });
  },

  'green-thumb'(ctx, t, p) {
    drawStageBackdrop(ctx, 'grass', t);
    const s = 0.88 + 0.12 * easeOutBack(seg(p, 0, 0.45));
    ctx.save();
    ctx.translate(480, 295);
    ctx.scale(s, s);
    // Bright emerald radial halo behind hand
    ctx.fillStyle = 'rgba(34, 197, 94, 0.25)';
    ctx.beginPath();
    ctx.arc(0, -15, 185, 0, Math.PI * 2);
    ctx.fill();

    // Wrist cuff
    drawRoundRect(ctx, -142, 16, 72, 118, 16);
    ctx.fillStyle = '#065f46';
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#022c22';
    ctx.stroke();

    // Palm & curled fingers — bright literal GREEN!
    ctx.fillStyle = '#22c55e';
    ctx.strokeStyle = '#14532d';
    ctx.lineWidth = 8;
    ctx.lineJoin = 'round';
    drawRoundRect(ctx, -78, -6, 178, 152, 34);
    ctx.fill();
    ctx.stroke();

    // Distinct bright-green thumb pointing straight UP!
    ctx.beginPath();
    ctx.moveTo(-42, -4);
    ctx.lineTo(-42, -132);
    ctx.quadraticCurveTo(-42, -176, 2, -176);
    ctx.quadraticCurveTo(44, -176, 44, -132);
    ctx.lineTo(44, -4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Fingernail highlight on thumb
    drawRoundRect(ctx, -18, -156, 36, 40, 12);
    ctx.fillStyle = '#86efac';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#14532d';
    ctx.stroke();

    // Knuckle dividers for 4 curled fingers
    ctx.strokeStyle = '#14532d';
    ctx.lineWidth = 6;
    [32, 70, 108].forEach((fy) => {
      ctx.beginPath();
      ctx.moveTo(42, fy);
      ctx.lineTo(96, fy);
      ctx.stroke();
    });
    ctx.restore();

    // Sprouts & flowers blooming right off the green thumb
    drawEmoji(ctx, '🌱', 480, 96 + Math.sin(t * 3) * 5, 76);
    drawEmoji(ctx, '🌻', 300, 195 + Math.cos(t * 2.5) * 6, 88);
    drawEmoji(ctx, '🌷', 665, 205 + Math.sin(t * 2.8) * 6, 88);
    drawEmoji(ctx, '✨', 375, 115, 58);
    drawEmoji(ctx, '✨', 585, 115, 58);
  },

  'guinea-pig'(ctx, t, p) {
    drawStageBackdrop(ctx, 'mint', t);
    drawEmoji(ctx, '🧪', 255, 295, 135, { rotation: -0.2 });
    drawEmoji(ctx, '🐷', 505, 295 + Math.sin(t * 3) * 8, 210, { scale: easeOutBack(seg(p, 0.1, 0.5)) });
    drawEmoji(ctx, '🪙', 715, 215, 102);
    drawEmoji(ctx, '🥽', 505, 200, 88);
  },

  'half-baked'(ctx, t, p) {
    drawStageBackdrop(ctx, 'warm', t);
    // Left half pale dough, right half golden baked cookie/loaf
    ctx.fillStyle = '#fef3c7';
    ctx.beginPath();
    ctx.arc(480, 285, 155, Math.PI * 0.5, Math.PI * 1.5);
    ctx.fill();
    ctx.fillStyle = '#b45309';
    ctx.beginPath();
    ctx.arc(480, 285, 155, -Math.PI * 0.5, Math.PI * 0.5);
    ctx.fill();
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(480, 285, 155, 0, Math.PI * 2);
    ctx.stroke();
    drawFlame(ctx, 695, 285, 1.3, t);
    draw3DBlockText(ctx, 'RAW', 395, 285, { size: 42, color: '#92400e', depthColor: '#fde68a', strokeColor: '#fff' });
    draw3DBlockText(ctx, 'DONE', 565, 285, { size: 40, color: '#fff', depthColor: '#451a03' });
  },

  'heavy-metal'(ctx, t, p) {
    drawStageBackdrop(ctx, 'night', t);
    drawEmoji(ctx, '🎸', 235, 265, 165, { rotation: -0.3 + Math.sin(t * 6) * 0.08 });
    drawEmoji(ctx, '🎸', 725, 265, 165, { rotation: 0.3 - Math.sin(t * 6) * 0.08, scaleX: -1 });
    drawEmoji(ctx, '🏋️', 480, 290, 200, { scale: easeOutBack(seg(p, 0.1, 0.5)) });
    draw3DBlockText(ctx, '1000 LB', 480, 120, { size: 54, color: '#cbd5e1', depthColor: '#1e293b' });
  },

  'window-shopping'(ctx, t, p) {
    drawStageBackdrop(ctx, 'sky', t);
    drawEmoji(ctx, '🛒', 480, 355, 235, { scale: easeOutBack(seg(p, 0.1, 0.5)) });
    drawEmoji(ctx, '🪟', 480, 205 + Math.sin(t * 3) * 10, 155, { scale: easeOutBack(seg(p, 0.25, 0.65)) });
    drawEmoji(ctx, '🏷️', 665, 215, 76);
  },

  // ---------------- 42 CHRISTMAS & HOLIDAY SCENES ----------------

  // 6 Multi-Zone Christmas Bonus Scenes
  'rockin-around-the-christmas-tree'(ctx, t) {
    drawStageBackdrop(ctx, 'christmas', t);
    // Giant decorated Christmas tree in center
    drawEmoji(ctx, '🎄', 480, 270, 340);
    // Rocking guitars, speakers & notes orbiting across ALL 9 zones
    drawEmoji(ctx, '🔊', 135, 385, 118, { scale: 1 + Math.abs(Math.sin(t * 6)) * 0.1 });
    drawEmoji(ctx, '🔊', 825, 385, 118, { scale: 1 + Math.abs(Math.cos(t * 6)) * 0.1 });
    const a1 = t * 1.4;
    drawEmoji(ctx, '🎸', 480 + Math.cos(a1) * 285, 225 + Math.sin(a1) * 95, 115, { rotation: -0.35 + Math.sin(t * 4) * 0.2 });
    drawEmoji(ctx, '🎸', 480 + Math.cos(a1 + Math.PI) * 285, 225 + Math.sin(a1 + Math.PI) * 95, 115, { rotation: 0.35 - Math.sin(t * 4) * 0.2, scaleX: -1 });
    drawEmoji(ctx, '🎵', 200, 120 + Math.sin(t * 4) * 12, 76);
    drawEmoji(ctx, '🎶', 760, 125 + Math.cos(t * 4) * 12, 76);
    drawChippy(ctx, 250, 405, { scale: 0.72, mood: 'cheering', santaHat: true, t });
  },

  'deck-the-halls'(ctx, t) {
    drawStageBackdrop(ctx, 'hearth', t);
    // Grand hallway perspective walls & doors across outer tiles
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 8;
    ctx.strokeRect(110, 80, 740, 380);
    drawEmoji(ctx, '🚪', 145, 290, 125);
    drawEmoji(ctx, '🚪', 815, 290, 125);
    drawEmoji(ctx, '🎄', 275, 325, 140);
    drawEmoji(ctx, '🎄', 685, 325, 140);
    drawEmoji(ctx, '✨', 190, 130, 76);
    drawEmoji(ctx, '✨', 775, 130, 76);
    // Deck of playing cards fanned across the hall!
    [-0.4, -0.2, 0, 0.2, 0.4].forEach((ang, i) => {
      ctx.save();
      ctx.translate(480, 295 + Math.sin(t * 2 + i) * 6);
      ctx.rotate(ang);
      drawRoundRect(ctx, -45, -75, 90, 140, 10);
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#dc2626';
      ctx.stroke();
      drawEmoji(ctx, i % 2 === 0 ? '♥️' : '♦️', 0, -5, 42);
      ctx.restore();
    });
    draw3DBlockText(ctx, 'HALLS', 480, 130, { size: 54, color: '#ffd94d', depthColor: '#450a0a' });
  },

  'white-christmas'(ctx, t) {
    drawStageBackdrop(ctx, 'christmas', t);
    // Snowy village across outer tiles
    drawEmoji(ctx, '⛄', 170, 365, 145);
    drawEmoji(ctx, '🎄', 805, 330, 195);
    drawEmoji(ctx, '❄️', 160, 120, 92, { rotation: t * 0.4 });
    drawEmoji(ctx, '❄️', 800, 125, 92, { rotation: -t * 0.4 });
    drawEmoji(ctx, '🎁', 295, 430, 92);
    drawEmoji(ctx, '🎁', 665, 430, 92);
    // Big pure snow-white CHRISTMAS letters in center
    draw3DBlockText(ctx, 'CHRISTMAS', 480, 265, { size: 112, color: '#ffffff', depthColor: '#64748b', strokeColor: '#0f172a', depth: 8 });
  },

  'walking-in-a-winter-wonderland'(ctx, t) {
    drawStageBackdrop(ctx, 'christmas', t);
    // Glowing archway spanning upper tiles
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(480, 285, 290, Math.PI, 0);
    ctx.stroke();
    draw3DBlockText(ctx, 'WONDERLAND', 480, 118, { size: 54, color: '#bae6fd', depthColor: '#0c4a6e' });
    drawEmoji(ctx, '⛄', 155, 365, 140);
    drawEmoji(ctx, '🎄', 810, 340, 185);
    drawEmoji(ctx, '❄️', 250, 210, 68);
    drawEmoji(ctx, '❄️', 715, 215, 68);
    // Chippy strolling cheerfully across the snow
    const wx = 290 + ((t * 85) % 380);
    drawChippy(ctx, wx, 345, { scale: 0.92, mood: 'cheering', santaHat: true, walk: t, t });
  },

  'santa-claus-is-coming-to-town'(ctx, t) {
    drawStageBackdrop(ctx, 'christmas', t);
    // Glowing city skyline along bottom row
    drawEmoji(ctx, '🏙️', 220, 395, 165);
    drawEmoji(ctx, '🏙️', 500, 395, 175);
    drawEmoji(ctx, '🏙️', 775, 395, 165);
    drawSignpost(ctx, 795, 295, 'TOWN →', '#fef08a', '#7c2d12');
    // Santa & reindeer swooping across upper tiles
    const sx = 120 + ((t * 145) % 690);
    const sy = 145 + Math.sin(t * 2.8) * 26;
    drawEmoji(ctx, '🛷', sx, sy, 130);
    drawEmoji(ctx, '🎅', sx - 8, sy - 42, 82);
    drawEmoji(ctx, '🦌', sx + 120, sy + 6, 108);
    drawArrow(ctx, sx + 165, sy + 45, 595, 325, '#ffd94d', 10);
  },

  'driving-home-for-christmas'(ctx, t) {
    drawStageBackdrop(ctx, 'christmas', t);
    // Snowy road curving toward cozy HOME on right
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.moveTo(0, 465);
    ctx.quadraticCurveTo(480, 370, 960, 405);
    ctx.lineTo(960, 520);
    ctx.lineTo(0, 540);
    ctx.closePath();
    ctx.fill();
    drawEmoji(ctx, '🎄', 145, 215, 155);
    drawEmoji(ctx, '🏡', 815, 290, 175);
    draw3DBlockText(ctx, 'HOME', 815, 165, { size: 50, color: '#fef08a', depthColor: '#7c2d12' });
    // Red car packed with tree driving left-to-right
    const cx = 140 + ((t * 120) % 560);
    drawEmoji(ctx, '🎄', cx, 325, 76);
    drawEmoji(ctx, '🚗', cx, 388, 135, { scaleX: -1 });
    drawEmoji(ctx, '🎁', cx - 65, 360, 62);
  },

  // 18 Christmas Starter Scenes
  'jingle-bells'(ctx, t, p) {
    drawStageBackdrop(ctx, 'christmas', t);
    const sw = Math.sin(t * 8) * 0.28;
    drawEmoji(ctx, '🔔', 360, 260, 185, { rotation: sw, scale: easeOutBack(seg(p, 0, 0.45)) });
    drawEmoji(ctx, '🔔', 600, 260, 185, { rotation: -sw, scale: easeOutBack(seg(p, 0.2, 0.65)) });
    drawEmoji(ctx, '🎵', 225, 170, 82, { alpha: seg(p, 0.45, 0.9) });
    drawEmoji(ctx, '🎶', 735, 170, 82, { alpha: seg(p, 0.45, 0.9) });
  },

  'silent-night'(ctx, t, p) {
    drawStageBackdrop(ctx, 'night', t);
    drawMoon(ctx, 320, 195, 105, '#fef08a', false);
    drawEmoji(ctx, '🤫', 625, 275, 185, { scale: easeOutBack(seg(p, 0.15, 0.6)) });
    drawEmoji(ctx, '🔇', 335, 355, 120, { alpha: seg(p, 0.4, 0.85) });
  },

  'frosty-the-snowman'(ctx, t, p) {
    drawStageBackdrop(ctx, 'christmas', t);
    drawEmoji(ctx, '⛄', 480, 295, 250, { scale: easeOutBack(seg(p, 0, 0.45)) });
    drawEmoji(ctx, '🎩', 480, 135, 108, { alpha: seg(p, 0.25, 0.7) });
    drawEmoji(ctx, '❄️', 255, 195, 92, { rotation: t * 0.6 });
    drawEmoji(ctx, '❄️', 705, 195, 92, { rotation: -t * 0.6 });
  },

  'rudolph-the-red-nosed-reindeer'(ctx, t, p) {
    drawStageBackdrop(ctx, 'christmas', t);
    drawEmoji(ctx, '🦌', 465, 275, 260, { scale: easeOutBack(seg(p, 0, 0.45)) });
    // Glowing ruby-red nose beacon
    const pulse = 1 + Math.sin(t * 7) * 0.2;
    const ng = ctx.createRadialGradient(415, 285, 6, 415, 285, 85 * pulse);
    ng.addColorStop(0, 'rgba(255,40,60,0.95)');
    ng.addColorStop(0.5, 'rgba(255,40,60,0.45)');
    ng.addColorStop(1, 'rgba(255,40,60,0)');
    ctx.fillStyle = ng;
    ctx.beginPath();
    ctx.arc(415, 285, 85 * pulse, 0, Math.PI * 2);
    ctx.fill();
    drawEmoji(ctx, '🔴', 415, 285, 72, { alpha: seg(p, 0.25, 0.7) });
  },

  'under-the-mistletoe'(ctx, t, p) {
    drawStageBackdrop(ctx, 'hearth', t);
    // Rocket MISSILE + TOE above Chippy!
    drawEmoji(ctx, '🚀', 405, 145, 125, { rotation: 0.7, scale: easeOutBack(seg(p, 0, 0.45)) });
    draw3DBlockText(ctx, '+', 490, 145, { size: 58, color: '#fff', depthColor: '#450a0a' });
    drawEmoji(ctx, '🦶', 580, 145, 125, { scale: easeOutBack(seg(p, 0.2, 0.65)) });
    drawChippy(ctx, 480, 365, { scale: 0.92, mood: 'happy', santaHat: true, t });
    drawEmoji(ctx, '❤️', 360, 290, 62, { alpha: seg(p, 0.45, 0.9) });
    drawEmoji(ctx, '❤️', 600, 290, 62, { alpha: seg(p, 0.45, 0.9) });
  },

  'christmas-cracker'(ctx, t, p) {
    drawStageBackdrop(ctx, 'hearth', t);
    const pull = Math.abs(Math.sin(t * 3.5)) * 28;
    drawEmoji(ctx, '🎁', 250 - pull, 275, 118);
    drawEmoji(ctx, '🎁', 710 + pull, 275, 118);
    drawRoundRect(ctx, 325, 225, 310, 100, 24);
    ctx.fillStyle = '#dc2626';
    ctx.fill();
    ctx.strokeStyle = '#ffd94d';
    ctx.lineWidth = 8;
    ctx.stroke();
    drawEmoji(ctx, '💥', 480, 270, 115, { alpha: seg(p, 0.2, 0.65) });
    drawEmoji(ctx, '👑', 480, 140 - pull * 0.6, 102, { alpha: seg(p, 0.35, 0.8) });
  },

  'stocking-filler'(ctx, t, p) {
    drawStageBackdrop(ctx, 'hearth', t);
    drawEmoji(ctx, '🧦', 480, 330, 225, { scale: easeOutBack(seg(p, 0, 0.45)) });
    const drop = ((t * 95) % 135);
    drawEmoji(ctx, '🍬', 425, 105 + drop, 76);
    drawEmoji(ctx, '🎁', 535, 90 + ((drop + 55) % 135), 76);
    drawArrow(ctx, 480, 95, 480, 210, '#ffd94d', 10);
  },

  'secret-santa'(ctx, t, p) {
    drawStageBackdrop(ctx, 'christmas', t);
    drawEmoji(ctx, '🎅', 480, 265, 235, { scale: easeOutBack(seg(p, 0, 0.45)) });
    drawEmoji(ctx, '🕶️', 480, 245, 145, { alpha: seg(p, 0.25, 0.7) });
    drawEmoji(ctx, '🤫', 665, 285, 105, { alpha: seg(p, 0.4, 0.85) });
  },

  'cold-turkey'(ctx, t, p) {
    drawStageBackdrop(ctx, 'ocean', t);
    const sh = Math.sin(t * 26) * 3;
    drawIceBlock(ctx, 480 + sh, 275, 310, 265);
    drawEmoji(ctx, '🦃', 480 + sh, 280, 195, { scale: easeOutBack(seg(p, 0.15, 0.55)) });
    drawEmoji(ctx, '❄️', 245, 165, 84);
    drawEmoji(ctx, '❄️', 715, 165, 84);
  },

  'snowball-effect'(ctx, t, p) {
    drawStageBackdrop(ctx, 'christmas', t);
    // Diagonal snowy slope
    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.moveTo(0, 160);
    ctx.lineTo(960, 465);
    ctx.lineTo(960, 540);
    ctx.lineTo(0, 540);
    ctx.closePath();
    ctx.fill();
    // Growing snowballs tumbling down
    const sizes = [32, 54, 82, 118];
    sizes.forEach((sz, i) => {
      const bx = 170 + i * 205;
      const by = 195 + i * 68;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#93c5fd';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(bx, by, sz * 0.6 * easeOutBack(seg(p, i * 0.14, i * 0.14 + 0.45)), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });
  },

  'three-wise-men'(ctx, t, p) {
    drawStageBackdrop(ctx, 'night', t);
    drawEmoji(ctx, '⭐', 480, 105, 108, { scale: 0.9 + Math.sin(t * 5) * 0.15 });
    [280, 480, 680].forEach((x, i) => {
      drawEmoji(ctx, '🎓', x, 210, 78, { alpha: seg(p, 0.15 + i * 0.1, 0.6) });
      drawEmoji(ctx, '🤴', x, 315, 145, { scale: easeOutBack(seg(p, 0.1 + i * 0.1, 0.55)) });
    });
  },

  'wrapping-paper'(ctx, t, p) {
    drawStageBackdrop(ctx, 'hearth', t);
    drawEmoji(ctx, '🧻', 480, 290, 220, { scale: easeOutBack(seg(p, 0, 0.45)) });
    drawEmoji(ctx, '🕶️', 480, 240, 130, { alpha: seg(p, 0.25, 0.7) });
    drawEmoji(ctx, '🎤', 640, 275 + Math.sin(t * 6) * 10, 125, { alpha: seg(p, 0.35, 0.8) });
    drawEmoji(ctx, '🎶', 295, 195, 86);
  },

  'gingerbread-man'(ctx, t, p) {
    drawStageBackdrop(ctx, 'hearth', t);
    drawEmoji(ctx, '🫚', 275, 290, 125, { scale: easeOutBack(seg(p, 0, 0.4)) });
    drawEmoji(ctx, '🍞', 480, 295, 135, { scale: easeOutBack(seg(p, 0.2, 0.6)) });
    drawEmoji(ctx, '🏃', 690, 285 + Math.sin(t * 5) * 12, 145, { scale: easeOutBack(seg(p, 0.4, 0.8)) });
  },

  'ugly-christmas-sweater'(ctx, t, p) {
    drawStageBackdrop(ctx, 'christmas', t);
    drawEmoji(ctx, '🧶', 255, 155, 86);
    drawEmoji(ctx, '🎄', 480, 285, 230, { alpha: 0.4 });
    drawEmoji(ctx, '🧥', 480, 285, 240, { scale: easeOutBack(seg(p, 0, 0.45)) });
    drawEmoji(ctx, '🤢', 705, 165, 108, { alpha: seg(p, 0.3, 0.75) });
    draw3DBlockText(ctx, 'UGLY!', 250, 355, { size: 54, color: '#86efac', depthColor: '#14532d' });
  },

  'tinsel-town'(ctx, t, p) {
    drawStageBackdrop(ctx, 'christmas', t);
    drawEmoji(ctx, '🏙️', 480, 320, 285, { scale: easeOutBack(seg(p, 0, 0.45)) });
    // Sparkling gold/silver garland draped over skyline
    ctx.strokeStyle = '#ffd94d';
    ctx.lineWidth = 10;
    ctx.setLineDash([16, 12]);
    ctx.beginPath();
    ctx.moveTo(220, 245);
    ctx.quadraticCurveTo(480, 355, 740, 225);
    ctx.stroke();
    ctx.setLineDash([]);
    drawEmoji(ctx, '✨', 320, 220, 76, { scale: 0.9 + Math.sin(t * 5) * 0.2 });
    drawEmoji(ctx, '✨', 640, 200, 76, { scale: 0.9 + Math.cos(t * 5) * 0.2 });
  },

  'twelve-days-of-christmas'(ctx, t, p) {
    drawStageBackdrop(ctx, 'hearth', t);
    draw3DBlockText(ctx, '12', 330, 270, { size: 195, color: '#ffd94d', depthColor: '#7c2d12', scale: easeOutBack(seg(p, 0, 0.45)) });
    drawEmoji(ctx, '📅', 640, 215, 145, { alpha: seg(p, 0.25, 0.7) });
    drawEmoji(ctx, '🍐', 640, 385, 118, { alpha: seg(p, 0.4, 0.85) });
  },

  'jack-frost'(ctx, t, p) {
    drawStageBackdrop(ctx, 'christmas', t);
    drawIceBlock(ctx, 480, 270, 270, 330);
    drawRoundRect(ctx, 380, 145, 200, 250, 18);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#38bdf8';
    ctx.stroke();
    draw3DBlockText(ctx, 'J', 480, 275, { size: 175, color: '#0284c7', depthColor: '#0c4a6e', scale: easeOutBack(seg(p, 0.15, 0.6)) });
    drawEmoji(ctx, '❄️', 275, 175, 92, { rotation: t * 0.5 });
    drawEmoji(ctx, '❄️', 685, 365, 92, { rotation: -t * 0.5 });
  },

  'sleigh-ride'(ctx, t, p) {
    drawStageBackdrop(ctx, 'christmas', t);
    const sx = 160 + ((t * 140) % 580);
    drawEmoji(ctx, '🛷', sx, 315, 185, { scale: easeOutBack(seg(p, 0, 0.45)) });
    drawChippy(ctx, sx, 225, { scale: 0.72, mood: 'cheering', santaHat: true, t });
    drawEmoji(ctx, '💨', sx - 125, 345, 76);
  },

  // 18 Christmas Super Scenes
  'candy-cane'(ctx, t, p) {
    drawStageBackdrop(ctx, 'hearth', t);
    drawEmoji(ctx, '🍬', 300, 285, 130, { scale: easeOutBack(seg(p, 0, 0.45)) });
    drawEmoji(ctx, '🦯', 580, 275, 210, { scale: easeOutBack(seg(p, 0.2, 0.6)) });
    drawEmoji(ctx, '🍭', 435, 155, 92);
  },

  'christmas-eve'(ctx, t, p) {
    drawStageBackdrop(ctx, 'christmas', t);
    drawRoundRect(ctx, 355, 135, 250, 270, 22);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.fillStyle = '#dc2626';
    drawRoundRect(ctx, 355, 135, 250, 74, 22);
    ctx.fill();
    draw3DBlockText(ctx, 'DEC', 480, 174, { size: 42, color: '#fff', depthColor: '#7f1d1d', depth: 2 });
    draw3DBlockText(ctx, '24', 480, 305, { size: 145, color: '#0f172a', depthColor: '#cbd5e1', strokeColor: '#fff', depth: 3 });
    drawEmoji(ctx, '🎄', 210, 330, 150);
    drawEmoji(ctx, '🌙', 750, 165, 118);
  },

  'north-pole'(ctx, t, p) {
    drawStageBackdrop(ctx, 'christmas', t);
    drawEmoji(ctx, '🧭', 265, 260, 155, { scale: easeOutBack(seg(p, 0, 0.45)) });
    draw3DBlockText(ctx, 'N', 265, 125, { size: 78, color: '#ff3b5c', depthColor: '#450a0a' });
    // Red-and-white striped pole
    ctx.fillStyle = '#fff';
    ctx.fillRect(575, 125, 42, 315);
    ctx.fillStyle = '#dc2626';
    for (let y = 140; y < 420; y += 56) ctx.fillRect(575, y, 42, 26);
    drawEmoji(ctx, '🔴', 596, 118, 68);
  },

  'snow-angel'(ctx, t, p) {
    drawStageBackdrop(ctx, 'christmas', t);
    drawEmoji(ctx, '❄️', 250, 260, 135, { rotation: t * 0.4 });
    drawEmoji(ctx, '❄️', 710, 260, 135, { rotation: -t * 0.4 });
    drawEmoji(ctx, '👼', 480, 265 + Math.sin(t * 2.5) * 14, 235, { scale: easeOutBack(seg(p, 0.1, 0.5)) });
  },

  'christmas-pudding'(ctx, t, p) {
    drawStageBackdrop(ctx, 'hearth', t);
    drawFlame(ctx, 480, 135, 1.15, t);
    drawEmoji(ctx, '🍮', 480, 305, 240, { scale: easeOutBack(seg(p, 0.1, 0.5)) });
    drawEmoji(ctx, '🎄', 220, 310, 125);
    drawEmoji(ctx, '🎄', 740, 310, 125);
  },

  'the-nutcracker'(ctx, t, p) {
    drawStageBackdrop(ctx, 'hearth', t);
    drawEmoji(ctx, '🥜', 310, 285, 175, { scale: easeOutBack(seg(p, 0, 0.45)) });
    drawEmoji(ctx, '💥', 480, 275, 125);
    drawEmoji(ctx, '🔨', 640, 265 + Math.sin(t * 4) * 18, 165, { rotation: -0.6 });
  },

  'elf-on-the-shelf'(ctx, t, p) {
    drawStageBackdrop(ctx, 'hearth', t);
    // Mounted wooden shelf
    drawRoundRect(ctx, 220, 345, 520, 42, 10);
    ctx.fillStyle = '#92400e';
    ctx.fill();
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 6;
    ctx.stroke();
    drawEmoji(ctx, '🧝', 480, 230 + Math.sin(t * 3) * 6, 200, { scale: easeOutBack(seg(p, 0.15, 0.55)) });
  },

  'fairy-lights'(ctx, t, p) {
    drawStageBackdrop(ctx, 'christmas', t);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(80, 240);
    ctx.quadraticCurveTo(480, 380, 880, 240);
    ctx.stroke();
    [230, 480, 730].forEach((fx, i) => {
      const fy = i === 1 ? 265 : 225;
      drawEmoji(ctx, '🧚', fx, fy + Math.sin(t * 4 + i) * 10, 145, { scale: easeOutBack(seg(p, i * 0.1, i * 0.1 + 0.45)) });
      drawEmoji(ctx, '💡', fx, fy - 75, 68);
    });
  },

  'reindeer-games'(ctx, t, p) {
    drawStageBackdrop(ctx, 'christmas', t);
    drawEmoji(ctx, '🦌', 480, 225, 200, { scale: easeOutBack(seg(p, 0, 0.45)) });
    drawEmoji(ctx, '🎮', 280, 375, 130);
    drawEmoji(ctx, '🎲', 480, 390, 118);
    drawEmoji(ctx, '♟️', 680, 375, 125);
  },

  'snow-globe'(ctx, t, p) {
    drawStageBackdrop(ctx, 'christmas', t);
    drawEmoji(ctx, '🌍', 480, 265, 230, { rotation: t * 0.25, scale: easeOutBack(seg(p, 0, 0.45)) });
    ctx.strokeStyle = 'rgba(200,245,255,0.9)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(480, 265, 165, 0, Math.PI * 2);
    ctx.stroke();
    drawEmoji(ctx, '❄️', 330, 155, 86);
    drawEmoji(ctx, '❄️', 630, 375, 86);
  },

  'boxing-day'(ctx, t, p) {
    drawStageBackdrop(ctx, 'hearth', t);
    draw3DBlockText(ctx, 'DEC 26', 480, 115, { size: 68, color: '#ffd94d', depthColor: '#7f1d1d' });
    const punch = Math.abs(Math.sin(t * 5)) * 26;
    drawEmoji(ctx, '🥊', 310 + punch, 290, 185);
    drawEmoji(ctx, '🥊', 650 - punch, 290, 185, { scaleX: -1 });
    drawEmoji(ctx, '🎁', 480, 395, 92);
  },

  'yule-log'(ctx, t, p) {
    drawStageBackdrop(ctx, 'hearth', t);
    drawEmoji(ctx, '🪵', 480, 295, 240, { scale: easeOutBack(seg(p, 0, 0.45)) });
    drawEmoji(ctx, '🎄', 240, 295, 130);
    drawEmoji(ctx, '🎄', 720, 295, 130);
    drawEmoji(ctx, '🍰', 480, 145, 96);
  },

  'mulled-wine'(ctx, t, p) {
    drawStageBackdrop(ctx, 'hearth', t);
    drawEmoji(ctx, '🍷', 385, 285, 235, { scale: easeOutBack(seg(p, 0, 0.45)) });
    drawEmoji(ctx, '🤔', 625, 245 + Math.sin(t * 3) * 8, 155, { scale: easeOutBack(seg(p, 0.25, 0.65)) });
    draw3DBlockText(ctx, 'HMM...', 625, 115, { size: 46, color: '#ffd94d', depthColor: '#450a0a' });
  },

  'home-alone'(ctx, t, p) {
    drawStageBackdrop(ctx, 'christmas', t);
    drawEmoji(ctx, '🏠', 480, 280, 250, { scale: easeOutBack(seg(p, 0, 0.45)) });
    drawEmoji(ctx, '😱', 480, 115, 92, { alpha: seg(p, 0.25, 0.7) });
    draw3DBlockText(ctx, 'JUST ONE!', 480, 445, { size: 42, color: '#fef08a', depthColor: '#0f172a' });
  },

  'santa-paws'(ctx, t, p) {
    drawStageBackdrop(ctx, 'christmas', t);
    drawEmoji(ctx, '🎅', 360, 270, 200, { scale: easeOutBack(seg(p, 0, 0.45)) });
    drawEmoji(ctx, '🐾', 610, 275 + Math.sin(t * 4) * 10, 175, { scale: easeOutBack(seg(p, 0.2, 0.65)) });
  },

  'pigs-in-blankets'(ctx, t, p) {
    drawStageBackdrop(ctx, 'hearth', t);
    drawRoundRect(ctx, 210, 250, 540, 185, 32);
    ctx.fillStyle = '#dc2626';
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#ffd94d';
    ctx.stroke();
    drawEmoji(ctx, '🐷', 365, 225, 155, { scale: easeOutBack(seg(p, 0.1, 0.5)) });
    drawEmoji(ctx, '🐷', 595, 225, 155, { scale: easeOutBack(seg(p, 0.25, 0.65)) });
  },

  'christmas-star'(ctx, t, p) {
    drawStageBackdrop(ctx, 'christmas', t);
    drawEmoji(ctx, '🎄', 480, 345, 240);
    drawEmoji(ctx, '⭐', 480, 145, 165, { scale: (0.9 + Math.sin(t * 5) * 0.14) * easeOutBack(seg(p, 0.1, 0.5)) });
  },

  'seasons-greetings'(ctx, t, p) {
    drawStageBackdrop(ctx, 'hearth', t);
    drawEmoji(ctx, '🧂', 350, 305, 195, { scale: easeOutBack(seg(p, 0, 0.45)) });
    drawEmoji(ctx, '👋', 560, 285, 165, { rotation: Math.sin(t * 6) * 0.25, scale: easeOutBack(seg(p, 0.2, 0.65)) });
    draw3DBlockText(ctx, 'HELLO!', 560, 140, { size: 54, color: '#fef08a', depthColor: '#450a0a' });
  },

  // ---------------- CUSTOM USER-BUILT PUZZLE RENDERER ----------------
  custom(ctx, t, p, puzzle) {
    const cs = (puzzle && puzzle.customScene) || {};
    drawStageBackdrop(ctx, cs.theme || 'studio', t);
    const items = Array.isArray(cs.items) ? cs.items : [];
    items.forEach((item, idx) => {
      const ix = Number.isFinite(item.x) ? item.x : 480;
      const iy = Number.isFinite(item.y) ? item.y : 270;
      const size = Number.isFinite(item.size) ? item.size : 96;
      let dx = 0;
      let dy = 0;
      let rot = 0;
      let scale = easeOutBack(seg(p, idx * 0.08, idx * 0.08 + 0.45));
      if (item.motion === 'bounce') dy = -Math.abs(Math.sin(t * 4 + idx)) * 28;
      if (item.motion === 'float') dy = Math.sin(t * 2.5 + idx) * 18;
      if (item.motion === 'spin') rot = t * 1.4;
      if (item.motion === 'slide') dx = Math.sin(t * 2 + idx) * 65;
      if (item.motion === 'pulse') scale *= 0.9 + Math.sin(t * 5 + idx) * 0.14;

      if (item.kind === 'chippy') {
        drawChippy(ctx, ix + dx, iy + dy, { scale: size / 110, mood: item.content || 'happy', t, rotation: rot });
      } else if (item.kind === 'text') {
        draw3DBlockText(ctx, String(item.content || 'WORD'), ix + dx, iy + dy, {
          size,
          color: item.color || '#ffd94d',
          depthColor: '#5c3100',
          scale,
          rotation: rot,
        });
      } else {
        drawEmoji(ctx, String(item.content || '⭐'), ix + dx, iy + dy, size, { scale, rotation: rot });
      }
    });
  },
};

export function hasSceneRenderer(sceneKey) {
  return typeof SCENES[sceneKey] === 'function';
}

export function listSceneKeys() {
  return Object.keys(SCENES);
}

/**
 * Renders a single puzzle scene at normalized progress [0..1] and animation time tSeconds.
 */
export function renderPuzzleScene(ctx, puzzle, tSeconds = 0, revealProgress = 1) {
  if (!ctx || !puzzle) {
    drawStageBackdrop(ctx, 'studio', tSeconds);
    return;
  }
  const fn = SCENES[puzzle.sceneKey] || (puzzle.customScene ? SCENES.custom : null);
  ctx.save();
  if (fn) {
    fn(ctx, tSeconds, clamp01(revealProgress), puzzle);
  } else {
    drawStageBackdrop(ctx, 'studio', tSeconds);
    drawChippy(ctx, 480, 270, { scale: 1.2, mood: 'thinking', t: tSeconds });
  }
  ctx.restore();
}

/**
 * Renders the 3x3 iconic numbered Bonus Catchphrase tile doors on top of the live puzzle.
 * - Closed tiles are 100% opaque (no peeking!)
 * - Opening tiles animate with a smooth horizontal 3D shutter flip + sparkles
 * - Randomizer spotlight jumps across closed tiles in blazing gold
 */
export function renderBonusGridOverlay(ctx, state = {}, tSeconds = 0) {
  const revealedSet = new Set(state.revealedTiles || []);
  const tileOpenTimes = state.tileOpenTimes || {}; // index -> timestampMs opened
  const nowMs = state.nowMs || Date.now();
  const spotlightIdx = typeof state.spotlightIdx === 'number' ? state.spotlightIdx : -1;
  const cols = 3;
  const rows = 3;
  const tw = STAGE_W / cols;
  const th = STAGE_H / rows;

  for (let i = 0; i < 9; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = col * tw;
    const y = row * th;
    const isRevealed = revealedSet.has(i);
    const openAt = tileOpenTimes[i];
    const animAge = openAt ? (nowMs - openAt) / 450 : isRevealed ? 1 : 0;

    if (isRevealed && animAge >= 1) {
      // Tile fully open — thin glowing gold window bezel
      ctx.save();
      ctx.strokeStyle = 'rgba(255,217,77,0.38)';
      ctx.lineWidth = 3;
      ctx.strokeRect(x + 1.5, y + 1.5, tw - 3, th - 3);
      ctx.restore();
      continue;
    }

    const scaleX = isRevealed ? Math.max(0.01, Math.cos(clamp01(animAge) * (Math.PI / 2))) : 1;
    const cx = x + tw / 2;
    const cy = y + th / 2;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scaleX, 1);

    // 100% opaque bevelled metallic studio tile
    const tg = ctx.createLinearGradient(-tw / 2, -th / 2, tw / 2, th / 2);
    if (spotlightIdx === i) {
      tg.addColorStop(0, '#fff29c');
      tg.addColorStop(0.5, '#ffb703');
      tg.addColorStop(1, '#fb8500');
    } else {
      tg.addColorStop(0, '#2a4d9e');
      tg.addColorStop(0.5, '#173073');
      tg.addColorStop(1, '#0d1b47');
    }
    ctx.fillStyle = tg;
    ctx.fillRect(-tw / 2, -th / 2, tw, th);

    // Metallic bevel highlight & shadow
    ctx.strokeStyle = spotlightIdx === i ? '#ffffff' : '#f5c542';
    ctx.lineWidth = spotlightIdx === i ? 9 : 4;
    ctx.strokeRect(-tw / 2 + 3, -th / 2 + 3, tw - 6, th - 6);

    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 2;
    ctx.strokeRect(-tw / 2 + 12, -th / 2 + 12, tw - 24, th - 24);

    // Subtle sheen band
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath();
    ctx.moveTo(-tw / 2 + 10, -th / 2 + 10);
    ctx.lineTo(tw * 0.1, -th / 2 + 10);
    ctx.lineTo(-tw * 0.15, th / 2 - 10);
    ctx.lineTo(-tw / 2 + 10, th / 2 - 10);
    ctx.closePath();
    ctx.fill();

    // Big bold tile number 1..9
    draw3DBlockText(ctx, String(i + 1), 0, 4, {
      size: spotlightIdx === i ? 102 : 88,
      color: spotlightIdx === i ? '#1b1400' : '#ffd94d',
      depthColor: spotlightIdx === i ? '#b86c00' : '#091233',
      strokeColor: spotlightIdx === i ? '#ffffff' : '#4a2b00',
      depth: 6,
    });

    ctx.restore();

    // Opening sparkle burst
    if (isRevealed && animAge < 1) {
      ctx.save();
      ctx.globalAlpha = 1 - animAge;
      for (let s = 0; s < 8; s++) {
        const a = (s / 8) * Math.PI * 2 + tSeconds * 2;
        const r = animAge * 130;
        ctx.fillStyle = '#ffe97a';
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 7 * (1 - animAge), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }
}
