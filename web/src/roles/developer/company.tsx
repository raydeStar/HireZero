import { CodeXml } from "lucide-react";
import { DeveloperArt } from "./art";
import type { CompanyRoleUi } from "../company";
import { developerBusinessSetup, developerRecommendation } from "./businessSetup";

export const companyUi: CompanyRoleUi = {
  identity: { hue: 172, Glyph: CodeXml, Art: DeveloperArt },
  businessSetup: developerBusinessSetup,
  recommendation: developerRecommendation,
};
