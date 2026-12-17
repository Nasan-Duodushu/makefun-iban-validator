// Bulk IBAN checksum validator — fastest exact pass over the whole file.
//
// One scan over the raw bytes, no per-line strings, no regex, no splits:
// spaces are skipped in place, case is folded by table, and each line is
// decided the moment it can be — a bad character, a 35th significant
// character, or a non-letter in the country slots ends the line early and
// the rest is jumped over with the buffer's native newline search.
// The mod-97 walk runs over a reused 34-byte scratch in rearranged order
// (body first, then the four head characters), expanding letters to their
// two-digit values arithmetically. Output lines come from a prebuilt
// table indexed by country pair, so a million answers cost a million
// array pushes and one join.
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from "node:fs";

// Byte class table: -1 = not alphanumeric, 0..9 = digit value,
// 64+v = letter with IBAN value v (10..35). Space and newline handled apart.
const CLASS = new Int16Array(256).fill(-1);
for (let d = 0; d <= 9; d++) CLASS[48 + d] = d;
for (let i = 0; i < 26; i++) {
  CLASS[65 + i] = 64 + 10 + i;
  CLASS[97 + i] = 64 + 10 + i;
}

// Prebuilt answer lines: index ((a << 5) | b) * 2 + (valid ? 0 : 1),
// plus the XX pair at the end for lines without two leading letters.
const ANSWERS = new Array(32 * 32 * 2 + 2);
for (let a = 0; a < 26; a++) {
  for (let b = 0; b < 26; b++) {
    const cc = String.fromCharCode(65 + a, 65 + b);
    ANSWERS[((a << 5) | b) * 2] = cc + " VALID\n";
    ANSWERS[((a << 5) | b) * 2 + 1] = cc + " INVALID\n";
  }
}
ANSWERS[32 * 32 * 2] = "XX INVALID\n";
const XX_LINE = ANSWERS[32 * 32 * 2]; // junk lines are common; skip the index math

const scratch = new Uint8Array(34); // class values of the current line

function validate(data) {
  const out = [];
  const n = data.length;
  let pos = 0;
  while (pos < n) {
    // First significant character decides whether a country code exists.
    let i = pos;
    while (i < n && data[i] === 32) i++;
    if (i >= n || data[i] === 10) {          // empty / spaces-only line
      out.push(XX_LINE);
      pos = i + 1;
      continue;
    }
    let v = CLASS[data[i]];
    if (v < 64) {                            // digit or junk first
      out.push(XX_LINE);
      const nl = data.indexOf(10, i);
      pos = nl === -1 ? n : nl + 1;
      continue;
    }
    scratch[0] = v;
    // Second significant character.
    i++;
    while (i < n && data[i] === 32) i++;
    if (i >= n || data[i] === 10 || (v = CLASS[data[i]]) < 64) {
      out.push(XX_LINE);
      const nl = data.indexOf(10, i);
      pos = nl === -1 ? n : nl + 1;
      continue;
    }
    scratch[1] = v;
    const answerBase = (((scratch[0] - 74) << 5) | (scratch[1] - 74)) * 2;
    // Rest of the line: check digits at 2..3, alphanumerics after,
    // significant length capped at 34 — any failure ends the line now.
    let count = 2;
    let bad = false;
    i++;
    for (; i < n; i++) {
      const byte = data[i];
      if (byte === 10) break;
      if (byte === 32) continue;
      if (byte === 13 && (i + 1 >= n || data[i + 1] === 10)) continue;
      v = CLASS[byte];
      if (v < 0 || count >= 34 || (count < 4 && v >= 64)) { bad = true; break; }
      scratch[count++] = v;
    }
    if (bad) {
      out.push(ANSWERS[answerBase + 1]);
      const nl = data.indexOf(10, i);
      pos = nl === -1 ? n : nl + 1;
      continue;
    }
    pos = i + 1;
    if (count < 15) {
      out.push(ANSWERS[answerBase + 1]);
      continue;
    }
    // Mod 97 over the rearrangement: body (4..count), then head (0..4).
    let mod = 0;
    for (let k = 4; k < count; k++) {
      v = scratch[k];
      mod = v >= 64 ? (mod * 100 + v - 64) % 97 : (mod * 10 + v) % 97;
    }
    for (let k = 0; k < 4; k++) {
      v = scratch[k];
      mod = v >= 64 ? (mod * 100 + v - 64) % 97 : (mod * 10 + v) % 97;
    }
    out.push(ANSWERS[answerBase + (mod === 1 ? 0 : 1)]);
  }
  return out.join("");
}

let input = null;
try {
  for (const name of readdirSync("/input")) {
    if (name.endsWith(".in")) { input = name; break; }
  }
} catch { /* no /input: fall through to stdin */ }

if (input) {
  const data = readFileSync("/input/" + input);
  mkdirSync("/output", { recursive: true });
  writeFileSync("/output/" + input.slice(0, -3) + ".out", validate(data));
} else {
  process.stdout.write(validate(readFileSync(0)));
}
