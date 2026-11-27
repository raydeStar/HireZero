// Support's illustration (docs/adr/0197): a question answered, with a check. Original artwork; the shapes take the
// role's hue through the art-* classes in desk.css.
export function SupportArt() {
  return (
    <svg viewBox="0 0 240 160" role="presentation" aria-hidden="true">
      <path
        className="art-soft"
        d="M24 36 Q24 24 36 24 L126 24 Q138 24 138 36 L138 76 Q138 88 126 88 L62 88 L42 106 L46 88 L36 88 Q24 88 24 76 Z"
      />
      <rect className="art-mid" x="40" y="42" width="72" height="8" rx="4" />
      <rect className="art-mid" x="40" y="60" width="50" height="8" rx="4" />
      <path
        className="art-mid"
        d="M104 76 Q104 64 116 64 L204 64 Q216 64 216 76 L216 116 Q216 128 204 128 L194 128 L198 146 L176 128 L116 128 Q104 128 104 116 Z"
      />
      <circle className="art-strong" cx="160" cy="96" r="18" />
      <path className="art-check" d="M151 96 L157 103 L170 89" />
      <circle className="art-strong" cx="210" cy="34" r="4" />
      <circle className="art-mid" cx="192" cy="22" r="3" />
    </svg>
  );
}
