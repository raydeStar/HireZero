// The phone layout switches at one width. The shell turns its rail into a bottom bar at some max-width; the company
// workspace must drop to one column at that width or wider, or the page lands in a 0px column (blank desk at 689px).
import assert from "node:assert/strict";
import fs from "node:fs";

const css = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");

// Every max-width whose block gives `selector` a single grid column.
function oneColumnWidths(text, selector) {
  const widths = [];
  for (const media of text.matchAll(
    /@media \(max-width: (\d+)px\) \{([\s\S]*?)\n\}/g,
  )) {
    const rule = media[2].match(
      new RegExp(`\n  ${selector.replace(".", "\.")} \{([^}]*)\}`),
    );
    if (rule && /grid-template-columns: minmax\(0, 1fr\);/.test(rule[1]))
      widths.push(Number(media[1]));
  }
  return widths;
}

const shell = oneColumnWidths(css("../web/src/styles/shell.css"), ".fe-app");
const workspace = oneColumnWidths(
  css("../web/src/company/company.css"),
  ".co-workspace",
);
assert.ok(shell.length, "the shell has a one-column phone layout");
assert.ok(
  workspace.length,
  "the company workspace has a one-column phone layout",
);
assert.ok(
  Math.max(...workspace) >= Math.max(...shell),
  `the workspace goes to one column at ${Math.max(...workspace)}px, narrower than the shell's bottom bar at ${Math.max(...shell)}px`,
);

console.log("workspace breakpoint checks passed");
