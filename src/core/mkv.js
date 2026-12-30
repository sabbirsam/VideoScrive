// A small Matroska writer for H.264 frames that each carry their own time (variable frame rate), so a screen recording
// keeps exact timing without storing repeated pictures. Pure functions that return bytes; the caller writes them.
const enc = new TextEncoder();
const vintSize = (n) => { const b = new Uint8Array(8); b[0] = 0x01; let v = BigInt(n); for (let i = 7; i >= 1; i--) { b[i] = Number(v & 0xffn); v >>= 8n; } return b; };
const UNKNOWN = new Uint8Array([0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]);
const idBytes = (id) => { const out = []; let v = id; while (v > 0) { out.unshift(v & 0xff); v = Math.floor(v / 256); } return new Uint8Array(out); };
const cat = (...parts) => { const n = parts.reduce((z, p) => z + p.length, 0), o = new Uint8Array(n); let at = 0; for (const p of parts) { o.set(p, at); at += p.length; } return o; };
const el = (id, data) => cat(idBytes(id), vintSize(data.length), data);
const uint = (id, v) => { const out = []; let x = BigInt(v); do { out.unshift(Number(x & 0xffn)); x >>= 8n; } while (x > 0n); return el(id, new Uint8Array(out)); };
const str = (id, s) => el(id, enc.encode(s));
export const TIME_SCALE = 100000; // one unit = 0.1 ms

// The file start: header, an open-ended segment, info and the video track (avcC from the encoder as CodecPrivate).
export function mkvHead({ width, height, avcC }) {
  const header = el(0x1a45dfa3, cat(uint(0x4286, 1), uint(0x42f7, 1), uint(0x42f2, 4), uint(0x42f3, 8), str(0x4282, 'matroska'), uint(0x4287, 4), uint(0x4285, 2)));
  const info = el(0x1549a966, cat(uint(0x2ad7b1, TIME_SCALE), str(0x4d80, 'VideoScrive'), str(0x5741, 'VideoScrive')));
  const video = el(0xe0, cat(uint(0xb0, width), uint(0xba, height)));
  const track = el(0xae, cat(uint(0xd7, 1), uint(0x73c5, 1), uint(0x83, 1), str(0x86, 'V_MPEG4/ISO/AVC'), el(0x63a2, avcC), video));
  return cat(header, idBytes(0x18538067), UNKNOWN, info, el(0x1654ae6b, track));
}

// Frames in order: { t: microseconds, key, data }. Keeps the open cluster in `state` between calls.
export function mkvFrames(frames, state = {}) {
  const parts = [];
  for (const f of frames) {
    const u = Math.round(f.t / (TIME_SCALE / 1000));
    if (state.cluster === undefined || u - state.cluster > 30000 || (f.key && u - state.cluster > 10000)) { state.cluster = u; parts.push(cat(idBytes(0x1f43b675), UNKNOWN, uint(0xe7, u))); }
    const rel = u - state.cluster, head = new Uint8Array([0x81, (rel >> 8) & 0xff, rel & 0xff, f.key ? 0x80 : 0x00]);
    parts.push(el(0xa3, cat(head, f.data)));
  }
  return cat(...parts);
}
