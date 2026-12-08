// Structure checks for the browser edition's light and dark appearance. Run with: node tests/try-theme.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const styles = read("../src/styles.css");
const tryCss = read("../try/try.css");
const page = read("../try/index.html");
const entry = read("../try/main.tsx");

const declarations = (block) =>
  new Map(
    block
      .split(";")
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => [part.slice(0, part.indexOf(":")).trim(), part.slice(part.indexOf(":") + 1).trim()]),
  );
const blockAfter = (text, start) => {
  const from = text.indexOf(start);
  assert.notEqual(from, -1, "missing " + start);
  const open = text.indexOf("{", from);
  return text.slice(open + 1, text.indexOf("}", open));
};

// The named colours of the quantity task are defined once, in the shared stylesheet.
const light = declarations(blockAfter(styles, ":root{--ui-canvas:"));
assert.ok(light.size >= 40, "expected the named colours in one block");
for (const name of light.keys()) assert.match(name, /^--ui-[a-z0-9-]+$/);
const used = new Set(styles.match(/var\(--ui-[a-z0-9-]+\)/g).map((use) => use.slice(4, -1)));
for (const name of used) assert.ok(light.has(name), name + " is used but has no light value");
for (const name of light.keys()) assert.ok(used.has(name), name + " is defined but never used");

// The last general palette in the shared stylesheet, plus the three status colours.
const palette = declarations(blockAfter(styles, ":root{--bg:#f3f2ee"));
const status = ["--amber", "--red", "--green"];

// Both dark blocks carry the same values: one follows the system, one follows the button.
const system = blockAfter(tryCss, ':root:not([data-theme="light"])');
const chosen = blockAfter(tryCss, ':root[data-theme="dark"]');
assert.equal(system.trim(), chosen.trim(), "the two dark blocks differ");
assert.match(tryCss, /@media screen and \(prefers-color-scheme: dark\)\s*\{\s*:root:not\(\[data-theme="light"\]\)/);
assert.match(tryCss, /@media screen\s*\{\s*:root\[data-theme="dark"\]/);
const dark = declarations(system);
assert.equal(dark.get("color-scheme"), "dark");
for (const name of [...light.keys(), ...palette.keys(), ...status])
  assert.ok(dark.has(name), name + " has no dark value");
for (const name of dark.keys())
  assert.ok(name === "color-scheme" || light.has(name) || palette.has(name) || status.includes(name), name + " is not a known colour");

// Outside the two dark blocks the page stylesheet names colours only through tokens.
const outside = tryCss.replace(system, "").replace(chosen, "");
assert.doesNotMatch(outside, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);

// Text on the main surfaces keeps at least 4.5:1 in the dark values.
const channel = (value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((at) => channel(parseInt(hex.slice(at, at + 2), 16) / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(dark.get(a)), luminance(dark.get(b))].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
for (const [text, surface] of [
  ["--text", "--bg"], ["--text", "--panel"], ["--muted", "--panel"], ["--muted", "--bg"],
  ["--ui-ink", "--ui-surface"], ["--ui-ink", "--ui-field"], ["--ui-heading", "--panel"],
  ["--ui-accent-text", "--ui-accent-soft"], ["--ui-accent-text", "--ui-field"],
  ["--ui-on-accent", "--ui-accent"], ["--ui-on-accent-plain", "--ui-accent"],
  ["--ui-on-accent", "--ui-accent-hover"], ["--ui-warn-text", "--ui-warn-soft"],
  ["--ui-warn-mark", "--ui-warn-cell"], ["--ui-ink-soft", "--panel"], ["--tool-accent", "--bg"],
])
  assert.ok(contrast(text, surface) >= 4.5, text + " on " + surface + " is " + contrast(text, surface).toFixed(2));

// The page declares both appearances, keeps its strict content policy and loads nothing remote.
assert.match(page, /<meta name="color-scheme" content="light dark">/);
assert.match(page, /script-src 'self'/);
assert.doesNotMatch(tryCss, /url\(|@import/);
assert.match(entry, /className="theme-toggle"/);
assert.match(entry, /skilltape\.try\.theme/);
for (const label of ["切换到深色外观", "切换到浅色外观"]) assert.ok(entry.includes(label), label);

console.log("PASS: named colours defined and used, matching dark blocks, dark contrast, page declarations");
