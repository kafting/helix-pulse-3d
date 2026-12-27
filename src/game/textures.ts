import * as THREE from 'three';

export interface SurfaceMaps {
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export interface PillarMaps {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not create 2D canvas context');
  return [canvas, ctx];
}

// Deterministic pseudo-random helper so procedural textures look consistent and refined
function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Fine matte porcelain / sculpted travertine micro-grain bump + roughness maps
 * for ring wedges so surfaces catch soft studio light instead of looking flat.
 */
export function createCeramicMaps(): SurfaceMaps {
  const size = 256;
  const rand = seededRandom(4217);

  const [bumpCanvas, bumpCtx] = makeCanvas(size, size);
  const bumpImg = bumpCtx.createImageData(size, size);

  const [roughCanvas, roughCtx] = makeCanvas(size, size);
  const roughImg = roughCtx.createImageData(size, size);

  for (let i = 0; i < size * size; i++) {
    const baseNoise = rand();
    const fineSpeck = rand() > 0.965 ? (rand() - 0.5) * 42 : 0;
    const bVal = Math.max(0, Math.min(255, Math.round(128 + (baseNoise - 0.5) * 28 + fineSpeck)));
    const rVal = Math.max(120, Math.min(240, Math.round(168 + (baseNoise - 0.5) * 34)));

    const idx = i * 4;
    bumpImg.data[idx] = bVal;
    bumpImg.data[idx + 1] = bVal;
    bumpImg.data[idx + 2] = bVal;
    bumpImg.data[idx + 3] = 255;

    roughImg.data[idx] = rVal;
    roughImg.data[idx + 1] = rVal;
    roughImg.data[idx + 2] = rVal;
    roughImg.data[idx + 3] = 255;
  }

  bumpCtx.putImageData(bumpImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);

  // Soft cloudy travertine mineral veins on bump
  for (let i = 0; i < 18; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rx = 24 + rand() * 58;
    const ry = 8 + rand() * 22;
    const g = bumpCtx.createRadialGradient(x, y, 2, x, y, Math.max(rx, ry));
    const bright = rand() > 0.5;
    g.addColorStop(0, bright ? 'rgba(155,155,155,0.18)' : 'rgba(98,98,98,0.16)');
    g.addColorStop(1, 'rgba(128,128,128,0)');
    bumpCtx.save();
    bumpCtx.translate(x, y);
    bumpCtx.rotate(rand() * Math.PI);
    bumpCtx.scale(1, ry / rx);
    bumpCtx.fillStyle = g;
    bumpCtx.beginPath();
    bumpCtx.arc(0, 0, rx, 0, Math.PI * 2);
    bumpCtx.fill();
    bumpCtx.restore();
  }

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(0.35, 0.35);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(0.35, 0.35);

  return { bumpMap, roughnessMap };
}

/**
 * Subtle architectural fluted column texture so the central pillar has rich
 * tactile depth and reads cleanly as it rotates.
 */
export function createPillarMaps(): PillarMaps {
  const width = 512;
  const height = 256;
  const flutes = 24;
  const rand = seededRandom(8891);

  const [colorCanvas, cCtx] = makeCanvas(width, height);
  const [bumpCanvas, bCtx] = makeCanvas(width, height);

  cCtx.fillStyle = '#f8f8f8';
  cCtx.fillRect(0, 0, width, height);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, width, height);

  const fluteW = width / flutes;
  for (let i = 0; i < flutes; i++) {
    const x0 = i * fluteW;

    const cg = cCtx.createLinearGradient(x0, 0, x0 + fluteW, 0);
    cg.addColorStop(0.0, 'rgba(225,222,218,0.95)');
    cg.addColorStop(0.18, 'rgba(255,255,255,1.0)');
    cg.addColorStop(0.5, 'rgba(247,245,242,1.0)');
    cg.addColorStop(0.84, 'rgba(232,229,224,0.98)');
    cg.addColorStop(1.0, 'rgba(218,214,209,0.95)');
    cCtx.fillStyle = cg;
    cCtx.fillRect(x0, 0, fluteW + 0.5, height);

    const bg = bCtx.createLinearGradient(x0, 0, x0 + fluteW, 0);
    bg.addColorStop(0.0, '#626262');
    bg.addColorStop(0.15, '#c2c2c2');
    bg.addColorStop(0.5, '#969696');
    bg.addColorStop(0.85, '#c2c2c2');
    bg.addColorStop(1.0, '#626262');
    bCtx.fillStyle = bg;
    bCtx.fillRect(x0, 0, fluteW + 0.5, height);
  }

  // Subtle horizontal matte stone grain
  for (let y = 0; y < height; y += 2) {
    const a = 0.015 + rand() * 0.025;
    cCtx.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(180,170,160,${a})`;
    cCtx.fillRect(0, y, width, 2);
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1, 6);
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(1, 6);

  return { map, bumpMap };
}

/**
 * Organic paint-droplet splatter texture with soft edges and satellite droplets.
 */
export function createSplashTexture(): THREE.CanvasTexture {
  const size = 256;
  const cx = size / 2;
  const cy = size / 2;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = seededRandom(1337);

  ctx.clearRect(0, 0, size, size);

  // Main organic wavy blob
  ctx.beginPath();
  const steps = 40;
  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps) * Math.PI * 2;
    const wobble =
      1 +
      Math.sin(angle * 3 + 0.4) * 0.1 +
      Math.cos(angle * 5 - 0.8) * 0.07 +
      Math.sin(angle * 7 + 1.2) * 0.04;
    const r = 64 * wobble;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();

  const mainGrad = ctx.createRadialGradient(cx, cy, 8, cx, cy, 78);
  mainGrad.addColorStop(0, 'rgba(255,255,255,0.92)');
  mainGrad.addColorStop(0.72, 'rgba(255,255,255,0.84)');
  mainGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = mainGrad;
  ctx.fill();

  // Satellite droplets for natural splatter feel
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2 + (rand() - 0.5) * 0.55;
    const dist = 78 + rand() * 26;
    const dr = 8 + rand() * 11;
    const dx = cx + Math.cos(angle) * dist;
    const dy = cy + Math.sin(angle) * dist;

    const dg = ctx.createRadialGradient(dx, dy, 1, dx, dy, dr * 1.15);
    dg.addColorStop(0, 'rgba(255,255,255,0.9)');
    dg.addColorStop(0.7, 'rgba(255,255,255,0.72)');
    dg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = dg;
    ctx.beginPath();
    ctx.arc(dx, dy, dr * 1.15, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Soft warm radial contact shadow directly beneath the ball.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const cx = size / 2;
  const [canvas, ctx] = makeCanvas(size, size);

  const g = ctx.createRadialGradient(cx, cx, 4, cx, cx, cx);
  g.addColorStop(0, 'rgba(44, 30, 20, 0.52)');
  g.addColorStop(0.42, 'rgba(44, 30, 20, 0.24)');
  g.addColorStop(0.75, 'rgba(44, 30, 20, 0.06)');
  g.addColorStop(1, 'rgba(44, 30, 20, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Soft glowing bokeh dot for ambient floating dust motes & impact particles.
 */
export function createSparkleTexture(): THREE.CanvasTexture {
  const size = 64;
  const cx = size / 2;
  const [canvas, ctx] = makeCanvas(size, size);

  const g = ctx.createRadialGradient(cx, cx, 1, cx, cx, cx);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,248,236,0.72)');
  g.addColorStop(0.75, 'rgba(255,240,220,0.16)');
  g.addColorStop(1, 'rgba(255,240,220,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
