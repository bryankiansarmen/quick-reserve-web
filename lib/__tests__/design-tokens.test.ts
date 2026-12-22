import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");

describe("globals.css design tokens", () => {
  it("defines a dark custom variant driven by data-theme", () => {
    expect(css).toContain("@custom-variant dark");
    expect(css).toContain("[data-theme=dark]");
    expect(css).toMatch(/@media \(prefers-color-scheme: dark\)[\s\S]*\[data-theme=system\]/);
  });

  it.each([
    "--color-page",
    "--color-surface",
    "--color-surface-muted",
    "--color-fg",
    "--color-fg-muted",
    "--color-border-default",
  ])("defines %s", (token) => {
    expect(css).toContain(token + ":");
  });

  it("respects prefers-reduced-motion", () => {
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
  });

  it("does not use the off-palette #0a0a0a background", () => {
    expect(css).not.toContain("#0a0a0a");
  });
});
