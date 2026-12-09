import { Test } from "@nestjs/testing";
import { AuthService } from "../auth/auth.service";
import { AppConfigService } from "../config/app-config.service";
import { EMAIL_SENDER } from "./email/email-sender";
import { PasswordResetEmailService } from "./password-reset-email.service";

describe("PasswordResetEmailService", () => {
  let service: PasswordResetEmailService;
  let authService: { issuePasswordResetToken: jest.Mock };
  let emailSender: { send: jest.Mock };

  const now = new Date("2026-12-09T10:00:05.000Z");
  const job = { userId: "user-1", requestedAt: "2026-12-09T10:00:00.000Z" };
  const expiresAt = new Date("2026-12-09T11:00:05.000Z");

  beforeEach(async () => {
    authService = { issuePasswordResetToken: jest.fn() };
    emailSender = { send: jest.fn().mockResolvedValue({ id: "email-1" }) };
    const module = await Test.createTestingModule({
      providers: [
        PasswordResetEmailService,
        { provide: AuthService, useValue: authService },
        { provide: AppConfigService, useValue: { webOrigin: "http://localhost:3000/", passwordResetTtlMinutes: 60 } },
        { provide: EMAIL_SENDER, useValue: emailSender },
      ],
    }).compile();
    service = module.get(PasswordResetEmailService);
  });

  it("e-mails a link with the issued token", async () => {
    authService.issuePasswordResetToken.mockResolvedValue({
      email: "a@test.com",
      name: "A",
      token: "tok_en-1",
      expiresAt,
    });

    expect(await service.send(job, now)).toEqual({ sent: true });

    expect(authService.issuePasswordResetToken).toHaveBeenCalledWith(job, now);
    expect(emailSender.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "a@test.com",
        subject: "Reset your Job Tracker password",
        text: expect.stringContaining("http://localhost:3000/reset-password?token=tok_en-1"),
        idempotencyKey: `password-reset:user-1:${expiresAt.getTime()}`,
      }),
    );
  });

  it("sends nothing when no token was issued", async () => {
    authService.issuePasswordResetToken.mockResolvedValue(null);

    expect(await service.send(job, now)).toEqual({ sent: false });
    expect(emailSender.send).not.toHaveBeenCalled();
  });
});
