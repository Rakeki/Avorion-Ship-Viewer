import * as THREE from 'three';
import { GIFEncoder, quantize, applyPalette } from 'gifenc';

const SUPERSAMPLE = 2;
const nextTick = () => new Promise((r) => setTimeout(r, 0));

// Render a full 360° turntable with the styled renderer and encode it as a looping GIF.
export async function exportTurntableGif({ styled, scene, size, frames, seconds, transparent, placeCamera, onProgress }) {
  const big = size * SUPERSAMPLE;
  const rt = new THREE.WebGLRenderTarget(big, big, { type: THREE.UnsignedByteType });
  const cam = new THREE.PerspectiveCamera(35, 1, 0.1, 1000);
  const buf = new Uint8Array(big * big * 4);

  const bigCanvas = document.createElement('canvas');
  bigCanvas.width = bigCanvas.height = big;
  const bigCtx = bigCanvas.getContext('2d');
  const small = document.createElement('canvas');
  small.width = small.height = size;
  const smallCtx = small.getContext('2d', { willReadFrequently: true });
  smallCtx.imageSmoothingQuality = 'high';
  const imgData = bigCtx.createImageData(big, big);

  const rgbaFrames = [];
  try {
    for (let i = 0; i < frames; i++) {
      placeCamera(cam, (i / frames) * Math.PI * 2);
      styled.render(scene, cam, big, big, rt, SUPERSAMPLE);
      styled.renderer.readRenderTargetPixels(rt, 0, 0, big, big, buf);
      // flip vertically (GL is bottom-up)
      const row = big * 4;
      for (let y = 0; y < big; y++) imgData.data.set(buf.subarray((big - 1 - y) * row, (big - y) * row), y * row);
      bigCtx.putImageData(imgData, 0, 0);
      smallCtx.clearRect(0, 0, size, size);
      smallCtx.drawImage(bigCanvas, 0, 0, size, size);
      rgbaFrames.push(smallCtx.getImageData(0, 0, size, size).data);
      onProgress?.((i + 1) / frames * 0.7, `Rendering ${i + 1}/${frames}`);
      if (i % 3 === 0) await nextTick();
    }
  } finally {
    rt.dispose();
    styled.renderer.setRenderTarget(null);
  }

  // One shared palette sampled across the whole spin, so colours don't flicker between frames.
  const format = transparent ? 'rgba4444' : 'rgb565';
  const step = Math.max(1, Math.floor(frames / 12));
  const sample = [];
  for (let i = 0; i < frames; i += step) sample.push(rgbaFrames[i]);
  const joined = new Uint8Array(sample.length * size * size * 4);
  sample.forEach((f, k) => joined.set(f, k * f.length));
  const palette = quantize(joined, 256, { format, oneBitAlpha: transparent, clearAlpha: transparent });
  const transparentIndex = transparent ? Math.max(0, palette.findIndex((c) => c[3] === 0)) : 0;

  const gif = GIFEncoder();
  const delay = Math.round((seconds * 1000) / frames);
  for (let i = 0; i < frames; i++) {
    const index = applyPalette(rgbaFrames[i], palette, format);
    gif.writeFrame(index, size, size, {
      palette: i === 0 ? palette : undefined,
      delay,
      repeat: 0,
      transparent,
      transparentIndex,
      dispose: transparent ? 2 : -1,
    });
    onProgress?.(0.7 + ((i + 1) / frames) * 0.3, `Encoding ${i + 1}/${frames}`);
    if (i % 4 === 0) await nextTick();
  }
  gif.finish();
  return gif.bytes();
}
