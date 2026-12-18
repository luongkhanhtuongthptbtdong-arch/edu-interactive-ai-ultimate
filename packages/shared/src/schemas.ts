import { z } from 'zod';

export const emailSchema = z.string().trim().toLowerCase().email().max(254);

/** Mật khẩu: tối thiểu 10 ký tự, có chữ và số. */
export const passwordSchema = z
  .string()
  .min(10, 'Mật khẩu tối thiểu 10 ký tự')
  .max(128, 'Mật khẩu tối đa 128 ký tự')
  .regex(/[A-Za-zÀ-ỹ]/, 'Mật khẩu phải có chữ cái')
  .regex(/[0-9]/, 'Mật khẩu phải có chữ số');

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  fullName: z.string().trim().min(2).max(120),
  school: z.string().trim().max(200).optional(),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const refreshSchema = z.object({ refreshToken: z.string().min(20).max(512) });

/** Mã bản quyền dạng EDU-XXXXX-XXXXX-XXXXX-XXXXX (Crockford base32). */
export const LICENSE_KEY_REGEX = /^EDU-[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}$/;

export const licenseKeySchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(LICENSE_KEY_REGEX, 'Mã bản quyền không đúng định dạng EDU-XXXXX-XXXXX-XXXXX-XXXXX');

export const deviceInfoSchema = z.object({
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/, 'Fingerprint phải là SHA-256 hex'),
  name: z.string().trim().min(1).max(120),
  platform: z.string().trim().max(40),
  appVersion: z.string().trim().max(40),
});
export type DeviceInfo = z.infer<typeof deviceInfoSchema>;

export const activateSchema = z.object({
  licenseKey: licenseKeySchema,
  device: deviceInfoSchema,
});

export const leaseRefreshSchema = z.object({
  device: deviceInfoSchema,
});

export const licensePlanSchema = z.enum(['trial', 'standard', 'pro']);
export type LicensePlan = z.infer<typeof licensePlanSchema>;

export const createLicenseSchema = z
  .object({
    plan: licensePlanSchema,
    /** Thời hạn tính từ lần kích hoạt hợp lệ đầu tiên. Trial luôn = 7 ngày. */
    durationDays: z.number().int().min(1).max(3650),
    maxDevices: z.number().int().min(1).max(50),
    quantity: z.number().int().min(1).max(200).default(1),
    note: z.string().trim().max(500).optional(),
    /** Hạn chót phải kích hoạt (tùy chọn). */
    activateBefore: z.string().datetime().optional(),
  })
  .transform((v) => (v.plan === 'trial' ? { ...v, durationDays: 7, maxDevices: 1 } : v));
export type CreateLicenseInput = z.infer<typeof createLicenseSchema>;

export const extendLicenseSchema = z.object({
  days: z.number().int().min(1).max(3650),
  reason: z.string().trim().max(500).optional(),
});

export const setLicenseStatusSchema = z.object({
  status: z.enum(['active', 'suspended', 'revoked']),
  reason: z.string().trim().max(500).optional(),
});

export const updateLicensePolicySchema = z.object({
  maxDevices: z.number().int().min(1).max(50),
});

export const userStatusSchema = z.object({ status: z.enum(['active', 'disabled']) });

export const appVersionSchema = z.object({
  version: z.string().regex(/^\d+\.\d+\.\d+(-[0-9A-Za-z.]+)?$/),
  channel: z.enum(['stable', 'beta']).default('stable'),
  releaseNotes: z.string().max(10000).default(''),
  downloadUrl: z.string().url().max(1000).optional(),
  minSupported: z.boolean().default(false),
});

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
  q: z.string().trim().max(200).optional(),
});
