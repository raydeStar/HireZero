// A wiki page's version and whether an owner verified it (docs/adr/0197). Verified means approved: employees use it.
export function PageState({ version, verified, at }: { version: number; verified: boolean; at?: string | null }) {
  const when = at ? new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "";
  return (
    <span className={"co-state-chip co-page-state co-state-" + (verified ? "ready" : "review")}>
      Version {version} · {verified ? "Verified" + (when ? " " + when : "") : "Not verified yet"}
    </span>
  );
}
