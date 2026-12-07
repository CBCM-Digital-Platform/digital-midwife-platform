import { z } from "zod";

export const cycleSchema = z
    .object({
        name: z.string().trim().min(3, "Cycle name is required (min 3 characters)"),
        code: z.string().trim().optional(),
        description: z.string().optional(),
        startDate: z.string().min(1, "Start date is required"),
        endDate: z.string().min(1, "End date is required"),
        thematicAreas: z.array(z.string()).min(1, "Select at least one thematic area"),
    })
    .refine((d) => !d.startDate || !d.endDate || d.endDate > d.startDate, {
        message: "End date must be after start date",
        path: ["endDate"],
    });

export type CycleFormValues = z.infer<typeof cycleSchema>;