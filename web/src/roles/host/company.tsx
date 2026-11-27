import { Sparkles } from "lucide-react";
import { HostArt } from "./art";
import type { CompanyRoleUi } from "../company";
import { Onboarding } from "./Onboarding";

// HireZero, the onboarding host (docs/adr/0186): a new company's first screen, then it steps aside.
export const companyUi: CompanyRoleUi = {
  identity: { hue: 292, Glyph: Sparkles, Art: HostArt },
  onboarding: Onboarding,
};
