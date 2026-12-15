import { z } from "zod";
import { zodPhone, zodName } from "@/lib/validators";

export const profileSchema = z.object({
    fullName: zodName("Full name", 3),
    phone: zodPhone,
});

export type ProfileFormValues = z.infer<typeof profileSchema>;

export const passwordSchema = z
    .object({
        currentPassword: z.string().min(1, "Current password is required"),
        newPassword: z
            .string()
            .min(8, "Use at least 8 characters")
            .regex(/[A-Za-z]/, "Include at least one letter")
            .regex(/\d/, "Include at least one number"),
        confirmPassword: z.string().min(1, "Please confirm your new password"),
    })
    .refine((d) => d.newPassword === d.confirmPassword, {
        message: "Passwords do not match",
        path: ["confirmPassword"],
    })
    .refine((d) => d.newPassword !== d.currentPassword, {
        message: "New password must be different from the current one",
        path: ["newPassword"],
    });

export type PasswordFormValues = z.infer<typeof passwordSchema>;