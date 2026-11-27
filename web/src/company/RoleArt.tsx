import { roleIdentity } from "../roles/company";
import { avatarStyle } from "./avatar";

// A role's original illustration (docs/adr/0197) in its own hue. Decorative: screen readers skip it, and nothing
// renders for a role without one.
export function RoleArt({ roleId, className = "" }: { roleId?: string; className?: string }) {
  const identity = roleIdentity(roleId);
  if (!identity?.Art) return null;
  return (
    <span className={"co-role-art " + className} aria-hidden="true" style={avatarStyle("", identity.hue)}>
      <identity.Art />
    </span>
  );
}
