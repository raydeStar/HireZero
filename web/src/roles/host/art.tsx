// The host's illustration (docs/adr/0197): an open doorway with light coming through. Original artwork; the shapes
// take the role's hue through the art-* classes in desk.css.
export function HostArt() {
  return (
    <svg viewBox="0 0 240 160" role="presentation" aria-hidden="true">
      <path className="art-soft" d="M70 146 L70 64 Q70 22 120 22 Q170 22 170 64 L170 146 Z" />
      <path className="art-mid" d="M90 146 L90 70 Q90 42 120 42 Q150 42 150 70 L150 146 Z" />
      <path className="art-strong" d="M120 146 L150 70 L150 146 Z" />
      <path className="art-line" d="M40 146 L200 146" />
      <path className="art-strong" d="M196 40 L200 52 L212 56 L200 60 L196 72 L192 60 L180 56 L192 52 Z" />
      <path className="art-mid" d="M42 52 L45 60 L53 63 L45 66 L42 74 L39 66 L31 63 L39 60 Z" />
    </svg>
  );
}
