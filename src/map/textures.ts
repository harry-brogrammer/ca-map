import type maplibregl from 'maplibre-gl';

export const TEX_WATER_DAY = 'camap-water-day';
export const TEX_WATER_FLOOD = 'camap-water-flood';
export const TEX_WATER_NIGHT = 'camap-water-night';
export const TEX_RICE_DAY = 'camap-rice-day';
export const TEX_RICE_NIGHT = 'camap-rice-night';
export const TEX_FOREST_DAY = 'camap-forest-day';
export const TEX_FOREST_NIGHT = 'camap-forest-night';

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCtx(size = 256): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return canvas.getContext('2d')!;
}

function createWaterTexture(variant: 'day' | 'flood' | 'night'): ImageData {
  const size = 256;
  const ctx = makeCtx(size);

  const palette =
    variant === 'flood'
      ? { base: '#56ccf2', wave1: 'rgba(254, 240, 138, 0.36)', wave2: 'rgba(255, 255, 255, 0.34)', ripple: 'rgba(251, 191, 36, 0.22)' }
      : variant === 'night'
        ? { base: '#0c2d57', wave1: 'rgba(56, 189, 248, 0.22)', wave2: 'rgba(147, 197, 253, 0.16)', ripple: 'rgba(14, 165, 233, 0.18)' }
        : { base: '#38bdf8', wave1: 'rgba(255, 255, 255, 0.45)', wave2: 'rgba(186, 230, 253, 0.38)', ripple: 'rgba(2, 132, 199, 0.16)' };

  ctx.fillStyle = palette.base;
  ctx.fillRect(0, 0, size, size);

  // Seamless periodic sine waves (integer cycles across 256px)
  for (let row = 0; row < 16; row++) {
    const yBase = (row / 16) * size;
    ctx.beginPath();
    for (let x = 0; x <= size; x += 4) {
      const t = (x / size) * Math.PI * 2;
      const y = yBase + Math.sin(t * 2 + row * 1.1) * 3.5 + Math.cos(t * 4 - row * 0.7) * 1.6;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = row % 2 === 0 ? palette.wave1 : palette.wave2;
    ctx.lineWidth = row % 3 === 0 ? 2.2 : 1.3;
    ctx.stroke();
  }

  // Subtle specular shimmer streaks (wrapped horizontally for seamless tiling)
  const rand = seededRand(variant === 'flood' ? 77 : variant === 'night' ? 99 : 42);
  ctx.lineCap = 'round';
  for (let i = 0; i < 42; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 10 + rand() * 20;
    ctx.strokeStyle = i % 3 === 0 ? palette.wave1 : palette.ripple;
    ctx.lineWidth = 1 + rand() * 1.2;
    for (const ox of [-size, 0, size]) {
      ctx.beginPath();
      ctx.moveTo(x + ox, y);
      ctx.quadraticCurveTo(x + ox + len * 0.5, y - 1.8, x + ox + len, y);
      ctx.stroke();
    }
  }

  return ctx.getImageData(0, 0, size, size);
}

function createRicePaddyTexture(isDark: boolean): ImageData {
  const size = 256;
  const ctx = makeCtx(size);
  const rand = seededRand(isDark ? 301 : 101);

  ctx.fillStyle = isDark ? '#1c2b21' : '#d9f99d';
  ctx.fillRect(0, 0, size, size);

  const plots = [
    { x: 0, y: 0, w: 128, h: 86, day: '#bef264', night: '#1f3225', vertical: false },
    { x: 128, y: 0, w: 128, h: 86, day: '#86efac', night: '#1a2b20', vertical: true },
    { x: 0, y: 86, w: 96, h: 84, day: '#fde047', night: '#243728', vertical: true },
    { x: 96, y: 86, w: 160, h: 84, day: '#a3e635', night: '#1d3023', vertical: false },
    { x: 0, y: 170, w: 148, h: 86, day: '#6ee7b7', night: '#19291e', vertical: false },
    { x: 148, y: 170, w: 108, h: 86, day: '#d9f99d', night: '#223526', vertical: true },
  ];

  for (const p of plots) {
    ctx.fillStyle = isDark ? p.night : p.day;
    ctx.fillRect(p.x, p.y, p.w, p.h);

    // Cheerful spring rice crop rows
    ctx.strokeStyle = isDark ? 'rgba(134, 239, 172, 0.1)' : 'rgba(22, 163, 74, 0.18)';
    ctx.lineWidth = 1;
    if (p.vertical) {
      for (let x = p.x + 5; x < p.x + p.w - 3; x += 6) {
        ctx.beginPath();
        ctx.moveTo(x, p.y + 2);
        ctx.lineTo(x, p.y + p.h - 2);
        ctx.stroke();
      }
    } else {
      for (let y = p.y + 5; y < p.y + p.h - 3; y += 6) {
        ctx.beginPath();
        ctx.moveTo(p.x + 2, y);
        ctx.lineTo(p.x + p.w - 2, y);
        ctx.stroke();
      }
    }

    // Bright creamy-sand bunds
    ctx.strokeStyle = isDark ? 'rgba(63, 78, 66, 0.65)' : 'rgba(254, 243, 199, 0.8)';
    ctx.lineWidth = 2;
    ctx.strokeRect(p.x + 1, p.y + 1, p.w - 2, p.h - 2);
  }

  // Tiny water-glint flecks between stalks
  ctx.fillStyle = isDark ? 'rgba(56, 189, 248, 0.08)' : 'rgba(255, 255, 255, 0.22)';
  for (let i = 0; i < 60; i++) {
    ctx.fillRect(rand() * size, rand() * size, 2, 1.5);
  }

  return ctx.getImageData(0, 0, size, size);
}

function createForestTexture(isDark: boolean): ImageData {
  const size = 256;
  const ctx = makeCtx(size);
  const rand = seededRand(isDark ? 505 : 202);

  ctx.fillStyle = isDark ? '#15291e' : '#86efac';
  ctx.fillRect(0, 0, size, size);

  const greens = isDark
    ? ['#1b3b29', '#163324', '#214732', '#132a1d']
    : ['#4ade80', '#34d399', '#a3e635', '#22c55e'];

  // Seamless dappled canopy circles wrapped across edges
  for (let i = 0; i < 90; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 6 + rand() * 11;
    const col = greens[Math.floor(rand() * greens.length)]!;

    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox + r < 0 || x + ox - r > size || y + oy + r < 0 || y + oy - r > size) continue;
        ctx.beginPath();
        ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        ctx.fillStyle = col;
        ctx.fill();

        // Subtle sunlit crown highlight
        ctx.beginPath();
        ctx.arc(x + ox - r * 0.22, y + oy - r * 0.22, r * 0.45, 0, Math.PI * 2);
        ctx.fillStyle = isDark ? 'rgba(134, 239, 172, 0.06)' : 'rgba(255, 255, 255, 0.14)';
        ctx.fill();
      }
    }
  }

  return ctx.getImageData(0, 0, size, size);
}

export function registerProceduralTextures(map: maplibregl.Map): void {
  const entries: Array<[string, () => ImageData]> = [
    [TEX_WATER_DAY, () => createWaterTexture('day')],
    [TEX_WATER_FLOOD, () => createWaterTexture('flood')],
    [TEX_WATER_NIGHT, () => createWaterTexture('night')],
    [TEX_RICE_DAY, () => createRicePaddyTexture(false)],
    [TEX_RICE_NIGHT, () => createRicePaddyTexture(true)],
    [TEX_FOREST_DAY, () => createForestTexture(false)],
    [TEX_FOREST_NIGHT, () => createForestTexture(true)],
  ];

  for (const [id, factory] of entries) {
    if (!map.hasImage(id)) {
      map.addImage(id, factory(), { pixelRatio: 2 });
    }
  }
}
