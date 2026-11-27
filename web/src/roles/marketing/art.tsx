// Marketing's illustration (docs/adr/0197): a message going out to a growing audience. Original artwork; the shapes
// take the role's hue through the art-* classes in desk.css.
export function MarketingArt() {
  return (
    <svg viewBox="0 0 240 160" role="presentation" aria-hidden="true">
      <circle className="art-soft" cx="176" cy="58" r="44" />
      <circle className="art-mid" cx="198" cy="104" r="22" />
      <circle className="art-soft" cx="146" cy="116" r="14" />
      <path className="art-line" d="M28 118 L72 92 L102 104 L150 62 L188 40" />
      <circle className="art-strong" cx="72" cy="92" r="5" />
      <circle className="art-strong" cx="102" cy="104" r="5" />
      <circle className="art-strong" cx="150" cy="62" r="5" />
      <path className="art-strong" d="M178 30 L206 34 L186 54 Z" />
      <path className="art-strong" d="M30 46 L64 34 L64 70 L30 58 Z" />
      <rect className="art-mid" x="18" y="46" width="12" height="12" rx="3" />
      <path className="art-line" d="M74 40 Q84 52 74 64" />
      <path className="art-line" d="M84 32 Q100 52 84 72" />
    </svg>
  );
}
