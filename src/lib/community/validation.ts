import { z } from "zod";
import { EVENT_HELPER_PERMISSIONS } from "./permissions.ts";

const permissionSchema = z.enum(EVENT_HELPER_PERMISSIONS);

const permissionsSchema = z
  .array(permissionSchema)
  .min(1, "Choose at least one permission")
  .max(EVENT_HELPER_PERMISSIONS.length)
  .refine((values) => new Set(values).size === values.length, "Permissions must be unique");

export const createHelperInviteSchema = z
  .object({
    permissions: permissionsSchema,
  })
  .strict();

export const updateHelperSchema = z
  .object({
    permissions: permissionsSchema.optional(),
    status: z.enum(["active", "revoked"]).optional(),
  })
  .strict()
  .refine((value) => value.permissions !== undefined || value.status !== undefined, {
    message: "Provide permissions or status",
  });

export const updateRegistrationSchema = z
  .object({
    status: z.enum(["registered", "cancelled"]).optional(),
    checkedIn: z.boolean().optional(),
  })
  .strict()
  .refine((value) => (value.status === undefined) !== (value.checkedIn === undefined), {
    message: "Provide either status or checkedIn, not both",
  });

export type CreateHelperInviteInput = z.infer<typeof createHelperInviteSchema>;
export type UpdateHelperInput = z.infer<typeof updateHelperSchema>;
export type UpdateRegistrationInput = z.infer<typeof updateRegistrationSchema>;
