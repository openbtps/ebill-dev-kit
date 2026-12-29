// The samples' logo and drawn signature, made by code rather than stored: a 64 by 64 emblem as a BoundView image
// (RGBA, zlib with stored blocks, base64; any inflater reads it), and a signature's strokes on BTPS's 1000 by 300 canvas.
import type { SampleLogo } from "./types.ts";

const SIDE = 64;

/** The emblem's colour at (x, y): a blue disc with an amber band and a white mark. */
function pixel(x: number, y: number): [number, number, number, number] {
  const dx = x - 31.5;
  const dy = y - 31.5;
  if (Math.hypot(dx, dy) >= 30) return [0, 0, 0, 0];
  if (dy > -6 && dy < 6) return [232, 163, 61, 255];
  if (Math.abs(dx) < 6 && dy <= -6) return [255, 255, 255, 255];
  return [15, 76, 129, 255];
}

function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (const byte of bytes) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

/** `bytes` as a zlib stream of stored (uncompressed) deflate blocks. */
function zlibStored(bytes: Uint8Array): Uint8Array {
  const blocks = Math.max(1, Math.ceil(bytes.length / 65535));
  const out = new Uint8Array(2 + bytes.length + blocks * 5 + 4);
  out.set([0x78, 0x01]);
  let at = 2;
  for (let block = 0; block < blocks; block++) {
    const chunk = bytes.subarray(block * 65535, (block + 1) * 65535);
    out.set([block === blocks - 1 ? 1 : 0, chunk.length & 0xff, chunk.length >> 8, ~chunk.length & 0xff, (~chunk.length >> 8) & 0xff], at);
    out.set(chunk, at + 5);
    at += 5 + chunk.length;
  }
  const check = adler32(bytes);
  out.set([check >>> 24, (check >>> 16) & 0xff, (check >>> 8) & 0xff, check & 0xff], at);
  return out;
}

function base64(bytes: Uint8Array): string {
  let binary = "";
  for (let at = 0; at < bytes.length; at += 4096) binary += String.fromCharCode(...bytes.subarray(at, at + 4096));
  return btoa(binary);
}

function logo(): SampleLogo {
  const pixels = new Uint8Array(SIDE * SIDE * 4);
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) pixels.set(pixel(x, y), (y * SIDE + x) * 4);
  return { width: SIDE, height: SIDE, encoding: "rgba8-deflate", data: base64(zlibStored(pixels)) };
}

export const SAMPLE_LOGO: SampleLogo = logo();

/** A drawn signature: three strokes of whole points, a looping name and an underline. */
function drawnStrokes(): number[][] {
  const loop: number[] = [];
  for (let step = 0; step <= 120; step++) {
    const x = 80 + step * 5;
    const y = 150 - Math.round(60 * Math.sin(step / 6)) + Math.round(25 * Math.cos(step / 2));
    loop.push(x, Math.min(290, Math.max(10, y)));
  }
  const cross: number[] = [];
  for (let step = 0; step <= 20; step++) cross.push(300 + step * 10, 110 + Math.round(step / 2));
  const underline: number[] = [];
  for (let step = 0; step <= 40; step++) underline.push(60 + step * 20, 250 - Math.round(8 * Math.sin(step / 5)));
  return [loop, cross, underline];
}

export const DRAWN_SIGNATURE = { type: "drawn", strokes: drawnStrokes() } as const;
export const typedSignature = (text: string) => ({ type: "typed", text }) as const;
