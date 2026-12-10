import { z } from "zod";
import { districts } from "./districts";
import { createDateSchema, guestsSchema } from "./search-validation";

export const createHomeSearchSchema = (today?: string) => z.object({
  district: z.string().refine(
    (value) => value === "" || districts.some((district) => district === value),
    "Siyahıdan rayon seçin.",
  ),
  date: createDateSchema(today),
  guests: guestsSchema,
});

export const homeSearchSchema = createHomeSearchSchema();

export type HomeSearchValues = z.infer<typeof homeSearchSchema>;
