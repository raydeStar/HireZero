import type { ComponentType } from "react";
import type { BusinessProfile, Event, Role, Snapshot, Work } from "../company/api";
import type { ConversationDraft } from "../company/CompanyConversation";

// What an employee module contributes to the company workspace. Each web/src/roles/<id>/company.tsx exports one,
// and it renders only in the UI slots that module's manifest declares (docs/adr/0002-employee-module-contract.md).
export type SkillInput = {
  // Structured input for one skill: every field is required and the values are sent as a JSON object.
  label: string;
  fields: readonly string[];
  Editor: ComponentType<{ value: Record<string, string>; onChange: (value: Record<string, string>) => void }>;
};
// A card on Home for a role's standing work with the owner, such as Marketing's goal ladder.
export type HomeCardProps = {
  snapshot: Snapshot;
  refresh: () => Promise<void>;
  openWork: (task: Work) => void;
  openChat: (employee: Snapshot["data"]["employees"][number]) => void;
  // "chat": shown inside Home's conversation (the desk), where forms that start something live behind the role's
  // action button instead of filling the thread.
  placement?: "home" | "chat";
  // Switches Home to its overview, where the role's full cards (such as a goal ladder) are.
  openOverview?: () => void;
  // In the desk: answer a question the employee asked, in the conversation's message box.
  onAnswer?: (question: string) => void;
  // In the desk: start a correction to one part of a proposal in the message box, aimed at that proposal's task.
  onRevise?: (taskId: string, lead: string) => void;
  // In the desk: the conversation on screen, so a card can tell what that thread already shows.
  threadId?: string;
  employeeId?: string;
};
// A new company's first screen (docs/adr/0186): a guide that sets the company up in chat and hires its first teammate.
export type OnboardingProps = {
  snapshot: Snapshot;
  events: Event[];
  busy: boolean;
  memberRole?: string;
  drafts: Map<string, ConversationDraft>;
  updateDraft: (scope: string, update: (current: ConversationDraft | undefined) => ConversationDraft) => void;
  run: (action: string, fields: Record<string, unknown>) => Promise<unknown>;
  refresh: () => Promise<void>;
  onOpenWork: (task: Work) => void;
  // The first teammate has started: Home becomes their conversation.
  onDone: () => void;
  // The owner prefers the form.
  onUseForm: () => void;
};
// How an employee of this role looks (docs/adr/0197): a hue for the avatar and accents, and a small glyph. Presentation
// only, so it needs no manifest slot.
// How an employee of this role looks (docs/adr/0197): a hue, a small glyph for avatars, and an original illustration
// for larger places such as the desk's lead card.
export type RoleIdentity = {
  hue: number;
  Glyph: ComponentType<{ size?: number; strokeWidth?: number }>;
  Art?: ComponentType;
};
export type CompanyRoleUi = {
  identity?: RoleIdentity;
  // Shown with the "concierge" UI slot: onboarding for a company with no team yet.
  onboarding?: ComponentType<OnboardingProps>;
  skillInputs?: Record<string, SkillInput>;
  panels?: Record<string, ComponentType>;
  homeCard?: ComponentType<HomeCardProps>;
  // Shown right after Home's greeting, before results: for what matters most today, such as a shift's morning round.
  homeLead?: ComponentType<HomeCardProps>;
  // A compact control in the desk's header for the same standing work, such as starting a shift. Shown with homeLead.
  homeAction?: ComponentType<HomeCardProps>;
  // Lines in the employee's note (Home and the desk), in their own words: <li className="co-team-note-line">.
  noteLine?: ComponentType<{ snapshot: Snapshot; employee: Snapshot["data"]["employees"][number] }>;
  // The goal this role works toward, in the owner's approved words, for the desk's numbers panel
  // (docs/adr/0204-the-business-first-desk.md). Shown with homeCard.
  deskGoal?: (snapshot: Snapshot, employee: Snapshot["data"]["employees"][number]) => string | undefined;
  // What the employee says in the chat when the owner approves a draft of one of these skills (docs/adr/0185), in
  // place of the general "I'll treat it as final". Shown with homeLead.
  approvedSay?: Record<string, ComponentType<{ snapshot: Snapshot; employee: Snapshot["data"]["employees"][number] }>>;
  businessSetup?: (profile: BusinessProfile) => BusinessSetup;
  // Shared specificity: 3 requested work, 2 named deliverable, 1 topic, 0 general starting option.
  recommendation?: (profile: BusinessProfile) => { reason: string; priority: number; position?: number } | undefined;
  draftChecks?: Record<string, (body: string, task: Work, tasks: Work[]) => DraftCheck[]>;
};
export type DraftCheck = { label: string; detail: string; state: "pass" | "fail" | "review" };

export function draftChecks(role: Role | undefined, body: string, task: Work, tasks: Work[]): DraftCheck[] {
  if (!role?.uiSlots?.includes("draft-checks:" + task.skill)) return [];
  return byRole[role.id]?.draftChecks?.[task.skill]?.(body, task, tasks) ?? [];
}
export type BusinessSetup = {
  reason: string;
  responsibility: string;
  values: Record<string, string>;
  firstAssignment: { title: string; description: string; prompt: string; skill: string };
  companyKnowledge?: { id: string; version: number; digest: string };
};

// Picked up automatically: adding web/src/roles/<id>/company.tsx needs no edit here (docs/adr/0006).
const contributions = import.meta.glob<{ companyUi: CompanyRoleUi }>("./*/company.tsx", { eager: true });
const byRole: Record<string, CompanyRoleUi> = Object.fromEntries(
  Object.entries(contributions).map(([path, module]) => [path.split("/")[1], module.companyUi]),
);

export const roleIdentity = (roleId: string | undefined): RoleIdentity | undefined =>
  roleId ? byRole[roleId]?.identity : undefined;

export function skillInput(role: Role | undefined, skill: string): SkillInput | undefined {
  if (!role?.uiSlots?.includes("skill-input:" + skill)) return undefined;
  return byRole[role.id]?.skillInputs?.[skill];
}

// The onboarding host (docs/adr/0186) is never hired from a list: it arrives with a new company and steps aside.
export const hireable = (role: Role) => !role.uiSlots?.includes("concierge");

export function approvedBusinessProfile(snapshot: Snapshot): BusinessProfile | undefined {
  if (snapshot.data.business?.state !== "confirmed") return undefined;
  const knowledge = snapshot.data.knowledge.filter((k) => !k.departmentId && k.state === "approved").at(-1);
  return snapshot.data.businessProfiles
    ?.filter(
      (p) =>
        p.state === "approved" &&
        p.businessVersion === snapshot.data.business?.version &&
        p.knowledgeId === knowledge?.id,
    )
    .at(-1);
}

export function businessSetup(snapshot: Snapshot, roleId: string): BusinessSetup | undefined {
  const role = snapshot.data.roles.find((r) => r.id === roleId);
  if (!role?.uiSlots?.includes("business-setup")) return undefined;
  const profile = approvedBusinessProfile(snapshot);
  const setup = profile ? byRole[roleId]?.businessSetup?.(profile) : undefined;
  const knowledge = snapshot.data.knowledge.find((k) => k.id === profile?.knowledgeId);
  return setup && knowledge
    ? { ...setup, companyKnowledge: { id: knowledge.id, version: knowledge.version, digest: knowledge.digest } }
    : undefined;
}

export function teamRecommendations(snapshot: Snapshot) {
  const profile = approvedBusinessProfile(snapshot);
  if (!profile) return [];
  return recommendationsForProfile(snapshot.data.roles, profile);
}

export function setupForProfile(profile: BusinessProfile, role: Role): BusinessSetup | undefined {
  return role.uiSlots?.includes("business-setup") ? byRole[role.id]?.businessSetup?.(profile) : undefined;
}

export function recommendationsForProfile(roles: Role[], profile: BusinessProfile) {
  const choices = roles.flatMap((role) => {
    if (!role.uiSlots?.includes("business-setup") || !byRole[role.id]?.businessSetup) return [];
    const match = byRole[role.id]?.recommendation?.(profile);
    return match ? [{ role, ...match }] : [];
  });
  // Incidental topics should not compete with the work the owner actually asked for.
  const strongest = Math.max(0, ...choices.map((c) => c.priority));
  return choices
    .filter((c) => c.priority === strongest)
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.role.name.localeCompare(b.role.name))
    .slice(0, 3);
}

// Every panel contributed to a named slot by the given roles, in role order.
export function panels(roles: Role[], slot: string): { roleId: string; Panel: ComponentType }[] {
  return roles.flatMap((role) => {
    const Panel = role.uiSlots?.includes(slot) ? byRole[role.id]?.panels?.[slot] : undefined;
    return Panel ? [{ roleId: role.id, Panel }] : [];
  });
}

// Each role's Home card ("home-card" slot) or lead ("home-lead" slot), in role order.
export function homeCards(
  roles: Role[],
  slot: "home-card" | "home-lead" = "home-card",
): { roleId: string; Card: ComponentType<HomeCardProps> }[] {
  return roles.flatMap((role) => {
    const ui = byRole[role.id];
    const Card = role.uiSlots?.includes(slot) ? (slot === "home-lead" ? ui?.homeLead : ui?.homeCard) : undefined;
    return Card ? [{ roleId: role.id, Card }] : [];
  });
}

// The goal an employee's role works toward, for roles with a Home card ("home-card" slot).
export function deskGoal(snapshot: Snapshot, employeeId: string): string | undefined {
  const employee = snapshot.data.employees.find((e) => e.id === employeeId);
  const role = snapshot.data.roles.find((r) => r.id === employee?.roleId);
  return employee && role?.uiSlots?.includes("home-card") ? byRole[role.id]?.deskGoal?.(snapshot, employee) : undefined;
}

// Each role's desk header control, for roles that lead Home ("home-lead" slot).
export function homeActions(roles: Role[]): { roleId: string; Action: ComponentType<HomeCardProps> }[] {
  return roles.flatMap((role) => {
    const Action = role.uiSlots?.includes("home-lead") ? byRole[role.id]?.homeAction : undefined;
    return Action ? [{ roleId: role.id, Action }] : [];
  });
}

// Each role's note lines, for roles that lead Home ("home-lead" slot).
export function approvedSay(role: Role | undefined, skill: string) {
  return role?.uiSlots?.includes("home-lead") ? byRole[role.id]?.approvedSay?.[skill] : undefined;
}

export function onboardingFlow(roles: Role[]) {
  const role = roles.find((r) => r.uiSlots?.includes("concierge"));
  return role ? byRole[role.id]?.onboarding : undefined;
}

export function noteLines(
  roles: Role[],
): { roleId: string; Line: ComponentType<{ snapshot: Snapshot; employee: Snapshot["data"]["employees"][number] }> }[] {
  return roles.flatMap((role) => {
    const Line = role.uiSlots?.includes("home-lead") ? byRole[role.id]?.noteLine : undefined;
    return Line ? [{ roleId: role.id, Line }] : [];
  });
}
