import { CodeXml } from "lucide-react";
import type { CompanyRoleUi } from "../company";
import { developerBusinessSetup, developerRecommendation } from "./businessSetup";

export const companyUi: CompanyRoleUi = {
  identity: { hue: 172, Glyph: CodeXml },
  businessSetup: developerBusinessSetup,
  recommendation: developerRecommendation,
};
