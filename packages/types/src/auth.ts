import { z } from "zod";

/** Rules for a new password, shared by register and reset. */
export const NewPasswordSchema = z.string().min(8).max(72);

export const RegisterInputSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: NewPasswordSchema,
  name: z.string().trim().min(1).max(100),
});
export type RegisterInput = z.infer<typeof RegisterInputSchema>;

export const LoginInputSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});
export type LoginInput = z.infer<typeof LoginInputSchema>;

/** Public-safe user shape returned from auth endpoints — never includes passwordHash. */
export const AuthUserSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  name: z.string(),
});
export type AuthUser = z.infer<typeof AuthUserSchema>;

export const ForgotPasswordInputSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
});
export type ForgotPasswordInput = z.infer<typeof ForgotPasswordInputSchema>;

/** 32 random bytes as base64url, as sent in the reset e-mail's link. */
export const PasswordResetTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/, { message: "Invalid reset token" });

export const ResetPasswordInputSchema = z.object({
  token: PasswordResetTokenSchema,
  password: NewPasswordSchema,
});
export type ResetPasswordInput = z.infer<typeof ResetPasswordInputSchema>;
