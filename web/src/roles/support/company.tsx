import { Headset } from "lucide-react";
import type { CompanyRoleUi } from "../company";
import { ReplyBrief, replyFields } from "./ReplyBrief";

export const companyUi: CompanyRoleUi = {
  identity: { hue: 24, Glyph: Headset },
  skillInputs: {
    "support-reply": { label: "Customer reply", fields: replyFields, Editor: ReplyBrief },
  },
};
