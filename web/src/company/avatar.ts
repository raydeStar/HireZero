import type { CSSProperties } from "react";

// Up to two initials for a name, for an avatar without a role glyph.
export function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]!.toUpperCase())
      .join("") || "?"
  );
}

// A steady colour per name, so each employee is recognisable at a glance (UX round 10). A role's identity passes its
// own hue (docs/adr/0197).
export function avatarStyle(name: string, fixedHue?: number) {
  let hue = fixedHue ?? 0;
  if (fixedHue === undefined) for (const c of name) hue = (hue * 31 + c.charCodeAt(0)) % 360;
  return { "--hz-hue": String(hue) } as CSSProperties;
}
