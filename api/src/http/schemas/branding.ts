import { z } from "zod";

export const brandingUpdateSchema = z.object({
  companyName: z.string().trim().min(2).max(80).optional(),
});
