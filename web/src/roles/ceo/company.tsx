import { Compass } from "lucide-react";
import type { CompanyRoleUi } from "../company";
import { PlanGuidance } from "./PlanGuidance";
import { ceoBusinessSetup, ceoRecommendation } from "./businessSetup";

export const companyUi: CompanyRoleUi = {
  identity: { hue: 218, Glyph: Compass },
  panels: { "plan-guidance": PlanGuidance },
  businessSetup: ceoBusinessSetup,
  recommendation: ceoRecommendation,
};
