import { buildPasswordResetEmail } from "./password-reset";

const base = {
  userName: "Orhun",
  resetUrl: "http://localhost:3000/reset-password?token=abc_-123",
  ttlMinutes: 60,
};

describe("buildPasswordResetEmail", () => {
  it("builds subject and both bodies with the link and expiry", () => {
    const { subject, text, html } = buildPasswordResetEmail(base);

    expect(subject).toBe("Reset your Job Tracker password");
    expect(text).toContain("Hi Orhun,");
    expect(text).toContain(base.resetUrl);
    expect(text).toContain("expires in 1 hour");
    expect(html).toContain(`<a href="${base.resetUrl}">Choose a new password</a>`);
  });

  it("writes other expiry times in hours or minutes", () => {
    expect(buildPasswordResetEmail({ ...base, ttlMinutes: 120 }).text).toContain("expires in 2 hours");
    expect(buildPasswordResetEmail({ ...base, ttlMinutes: 30 }).text).toContain("expires in 30 minutes");
  });

  it("escapes the name and link in HTML", () => {
    const { html } = buildPasswordResetEmail({ ...base, userName: "<b>x</b>", resetUrl: "http://x/?a=1&b=2" });

    expect(html).toContain("Hi &lt;b&gt;x&lt;/b&gt;,");
    expect(html).toContain('href="http://x/?a=1&amp;b=2"');
  });
});
