// Developer's illustration (docs/adr/0197): an editor window beside a branch that merges back. Original artwork; the
// shapes take the role's hue through the art-* classes in desk.css.
export function DeveloperArt() {
  return (
    <svg viewBox="0 0 240 160" role="presentation" aria-hidden="true">
      <rect className="art-soft" x="20" y="22" width="132" height="104" rx="12" />
      <rect className="art-mid" x="20" y="22" width="132" height="18" rx="9" />
      <circle className="art-strong" cx="32" cy="31" r="3" />
      <circle className="art-strong" cx="42" cy="31" r="3" />
      <rect className="art-strong" x="34" y="54" width="44" height="7" rx="3.5" />
      <rect className="art-mid" x="46" y="70" width="64" height="7" rx="3.5" />
      <rect className="art-mid" x="46" y="86" width="48" height="7" rx="3.5" />
      <rect className="art-strong" x="34" y="102" width="30" height="7" rx="3.5" />
      <path className="art-line" d="M178 30 L178 132" />
      <path className="art-line" d="M178 56 Q212 64 212 86 Q212 108 178 116" />
      <circle className="art-strong" cx="178" cy="30" r="7" />
      <circle className="art-mid" cx="212" cy="86" r="7" />
      <circle className="art-strong" cx="178" cy="132" r="7" />
    </svg>
  );
}
