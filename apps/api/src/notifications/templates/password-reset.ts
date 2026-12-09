import { escapeHtml } from "./html";

export interface PasswordResetEmailInput {
  userName: string;
  resetUrl: string;
  /** How long the link works, for the "expires in …" line. */
  ttlMinutes: number;
}

function formatTtl(minutes: number): string {
  if (minutes % 60 === 0) {
    const hours = minutes / 60;
    return hours === 1 ? "1 hour" : `${hours} hours`;
  }
  return minutes === 1 ? "1 minute" : `${minutes} minutes`;
}

export function buildPasswordResetEmail(input: PasswordResetEmailInput): { subject: string; html: string; text: string } {
  const subject = "Reset your Job Tracker password";
  const ttl = formatTtl(input.ttlMinutes);

  const text = [
    `Hi ${input.userName},`,
    "",
    "Someone asked to reset the password for your Job Tracker account. Open this link to choose a new one:",
    "",
    input.resetUrl,
    "",
    `The link works once and expires in ${ttl}. Resetting logs you out on every device.`,
    "",
    "If you didn't ask for this, you can ignore this e-mail; your password stays the same.",
    "— Job Tracker",
  ].join("\n");

  const html = [
    `<p>Hi ${escapeHtml(input.userName)},</p>`,
    "<p>Someone asked to reset the password for your Job Tracker account.</p>",
    `<p><a href="${escapeHtml(input.resetUrl)}">Choose a new password</a></p>`,
    `<p>The link works once and expires in ${escapeHtml(ttl)}. Resetting logs you out on every device.</p>`,
    "<p>If you didn't ask for this, you can ignore this e-mail; your password stays the same.</p>",
    "<p>— Job Tracker</p>",
  ].join("\n");

  return { subject, html, text };
}
