import { Megaphone } from "lucide-react";
import { MarketingArt } from "./art";
import type { CompanyRoleUi } from "../company";
import { EmployeeBrief, marketingFields } from "./EmployeeBrief";
import { marketingBusinessSetup, marketingRecommendation } from "./businessSetup";
import { starterPlanChecks } from "./draftChecks";
import { ladderChecks } from "./ladder";
import { ladderGoal } from "./deskGoal";
import {
  MarketingHome,
  MarketingLadderApproved,
  MarketingLead,
  MarketingNoteLine,
  MarketingShiftAction,
} from "./ShiftCard";
import { morningChecks } from "./morning";

export const companyUi: CompanyRoleUi = {
  identity: { hue: 262, Glyph: Megaphone, Art: MarketingArt },
  draftChecks: {
    "marketing-starter-plan": starterPlanChecks,
    "marketing-goal-ladder": ladderChecks,
    "marketing-morning": morningChecks,
  },
  homeCard: MarketingHome,
  homeLead: MarketingLead,
  homeAction: MarketingShiftAction,
  noteLine: MarketingNoteLine,
  deskGoal: ladderGoal,
  approvedSay: { "marketing-goal-ladder": MarketingLadderApproved },
  businessSetup: marketingBusinessSetup,
  recommendation: marketingRecommendation,
  skillInputs: {
    "marketing-draft": { label: "Campaign brief", fields: marketingFields, Editor: EmployeeBrief },
  },
};
