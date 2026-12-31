// The protective lines. Paper money carries fine lines that a forger cannot draw again. Here they are drawn from the
// Safe's own post-quantum public key: another key gives another drawing, so the picture is data, not decoration.

const TAU = Math.PI * 2;

/**
 * An ML-DSA-65 public key is 32 bytes, then six polynomials of 256 numbers, ten bits each (FIPS 204, pkEncode).
 * The first 24 numbers of each polynomial, from 0 to 1, are enough to draw with.
 */
export function numbers(key) {
  const byte = (i) => parseInt(key.slice(2 + i * 2, 4 + i * 2), 16);
  return Array.from({ length: 6 }, (_, p) => Array.from({ length: 24 }, (_, i) => { const at = 32 + p * 320 + ((i * 10) >> 3); return (((byte(at) | (byte(at + 1) << 8)) >> ((i * 10) & 7)) & 1023) / 1023; }));
}

/** How far a line is from straight, at `u` pixels along it. `n` null: ordinary paper, where every line is the same. */
function shape(n, share) {
  if (!n) return (u) => 5 * Math.sin(u / 52) + 2.4 * Math.sin(u / 23 + 1);
  const at = share * 5, k = Math.min(4, Math.floor(at)), e = (at - k) ** 2 * (3 - 2 * (at - k)), c = n[k].map((x, i) => x + (n[k + 1][i] - x) * e);
  return (u) => { let y = 0; for (let h = 0; h < 7; h++) y += ((c[h * 2] * 0.8 + 0.2) * Math.sin(TAU * ((h + 1.6) * u / 780 + c[h * 2 + 1]))) / (1 + h * 0.62); return y * 8.5; };
}

/**
 * Lines that run from the Safe (0 to `cut`) over the perforation and across the order (`cut` to `length`).
 * @returns one entry per line: where it crosses the perforation, and its path on each side, in that side's own pixels
 */
export function weave(n, { cut, length, across, down, gap = 0 }) {
  const count = Math.max(8, Math.round(across / 15));
  return Array.from({ length: count }, (_, j) => {
    const base = ((j + 0.5) / count) * across, f = shape(n, (j + 0.5) / count), v = (u) => base + f(u);
    const run = (a, b, zero) => { const steps = Math.ceil((b - a) / 9); let d = ''; for (let i = 0; i <= steps; i++) { const u = a + ((b - a) * i) / steps, x = (u - zero).toFixed(1), y = v(u).toFixed(1); d += `${i ? 'L' : 'M'}${down ? `${y} ${x}` : `${x} ${y}`}`; } return d; };
    return { at: v(cut), safe: run(0, cut - gap, 0), order: run(cut + gap, length, cut) };
  });
}

/** The seal: one ring for each polynomial, each with a gap. The gaps stand in line only when the rings are turned home. */
export function seal(n, size) {
  return n.map((c, p) => {
    const R = size * (0.3 + p * 0.14), open = 0.17 / (0.3 + p * 0.14); let d = '';
    for (let i = 0; i <= 150; i++) {
      const a = open / 2 + ((TAU - open) * i) / 150; let r = R;
      for (let h = 0; h < 4; h++) r += ((c[14 + h] - 0.1) * size * 0.05 * Math.sin((5 + h * 6) * a + TAU * c[18 + h])) / (1 + h * 0.4);
      d += `${i ? 'L' : 'M'}${(r * Math.cos(a)).toFixed(1)} ${(r * Math.sin(a)).toFixed(1)}`;
    }
    return { d, turn: (p % 2 ? 1 : -1) * (46 + c[22] * 84) };
  });
}
