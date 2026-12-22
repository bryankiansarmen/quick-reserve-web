import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");

/** Returns the body of the first block that starts with `header {`. */
function block(source: string, header: string): string {
  const start = source.indexOf(header);
  if (start < 0) throw new Error(`missing ${header}`);
  let i = source.indexOf("{", start);
  const begin = i + 1;
  let depth = 0;
  for (; i < source.length; i++) {
    if (source[i] === "{") depth++;
    else if (source[i] === "}" && --depth === 0) return source.slice(begin, i);
  }
  throw new Error(`unbalanced ${header}`);
}

function tokens(body: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of body.matchAll(/--([a-z-]+):\s*(#[0-9a-fA-F]{6})/g)) out[m[1]] = m[2];
  return out;
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

const themes = {
  light: tokens(block(css, ":root")),
  dark: tokens(block(css, "\n[data-theme=dark] {")),
  system: tokens(block(block(css, "\n@media (prefers-color-scheme: dark) {"), "[data-theme=system]")),
};

describe("globals.css design tokens", () => {
  it("defines a dark custom variant driven by data-theme", () => {
    const variant = block(css, "@custom-variant dark");
    expect(variant).toContain("[data-theme=dark]");
    expect(variant).toMatch(/@media \(prefers-color-scheme: dark\)[\s\S]*\[data-theme=system\]/);
  });

  it.each([
    "--color-page",
    "--color-surface",
    "--color-surface-muted",
    "--color-fg",
    "--color-fg-muted",
    "--color-border-default",
    "--color-primary-fg",
  ])("defines %s", (token) => {
    expect(css).toContain(token + ":");
  });

  it("defines the border-default utility", () => {
    expect(css).toMatch(/@utility border-default\s*\{[^}]*border-color:\s*var\(--border-default\)/);
  });

  it("respects prefers-reduced-motion", () => {
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
  });

  it("does not use the off-palette #0a0a0a background", () => {
    expect(css).not.toContain("#0a0a0a");
  });

  it("keeps the system theme identical to the dark theme", () => {
    expect(themes.system).toEqual(themes.dark);
  });

  describe.each(["light", "dark"] as const)("%s contrast", (name) => {
    const t = themes[name];
    for (const text of ["fg", "fg-muted"]) {
      for (const surface of ["page", "surface", "surface-muted"]) {
        it(`${text} on ${surface} is at least 4.5:1`, () => {
          expect(t[text]).toBeDefined();
          expect(t[surface]).toBeDefined();
          expect(contrast(t[text], t[surface])).toBeGreaterThanOrEqual(4.5);
        });
      }
    }
    for (const surface of ["page", "surface"]) {
      it(`primary-fg on ${surface} is at least 4.5:1`, () => {
        expect(t["primary-fg"]).toBeDefined();
        expect(contrast(t["primary-fg"], t[surface])).toBeGreaterThanOrEqual(4.5);
      });
    }
  });
});
