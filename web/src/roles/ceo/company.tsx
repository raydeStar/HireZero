import { Compass } from "lucide-react";
import { CeoArt } from "./art";
import type { CompanyRoleUi } from "../company";
import { PlanGuidance } from "./PlanGuidance";
import { ceoBusinessSetup, ceoRecommendation } from "./businessSetup";

export const companyUi: CompanyRoleUi = {
  identity: { hue: 218, Glyph: Compass, Art: CeoArt },
  panels: { "plan-guidance": PlanGuidance },
  businessSetup: ceoBusinessSetup,
  recommendation: ceoRecommendation,
};
