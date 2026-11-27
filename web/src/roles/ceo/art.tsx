// The strategy lead's illustration (docs/adr/0197): a route with milestones toward a flag, and a compass ring.
// Original artwork; the shapes take the role's hue through the art-* classes in desk.css.
export function CeoArt() {
  return (
    <svg viewBox="0 0 240 160" role="presentation" aria-hidden="true">
      <circle className="art-soft" cx="176" cy="62" r="46" />
      <circle className="art-line" cx="176" cy="62" r="30" />
      <path className="art-strong" d="M176 38 L184 62 L176 86 L168 62 Z" />
      <path className="art-line" d="M24 136 Q60 128 72 110 Q86 88 118 96 Q150 104 158 132" />
      <circle className="art-mid" cx="72" cy="110" r="7" />
      <circle className="art-mid" cx="118" cy="96" r="7" />
      <path className="art-line" d="M158 132 L158 108" />
      <path className="art-strong" d="M158 108 L182 114 L158 122 Z" />
      <rect className="art-mid" x="20" y="28" width="56" height="10" rx="5" />
      <rect className="art-soft" x="20" y="46" width="40" height="10" rx="5" />
    </svg>
  );
}
