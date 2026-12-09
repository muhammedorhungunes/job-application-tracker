import { Inject, Injectable, Logger } from "@nestjs/common";
import { AuthService } from "../auth/auth.service";
import { AppConfigService } from "../config/app-config.service";
import { EMAIL_SENDER, type EmailSender } from "./email/email-sender";
import type { SendPasswordResetJobData } from "./notifications.constants";
import { buildPasswordResetEmail } from "./templates/password-reset";

@Injectable()
export class PasswordResetEmailService {
  private readonly logger = new Logger(PasswordResetEmailService.name);

  constructor(
    private readonly authService: AuthService,
    private readonly config: AppConfigService,
    @Inject(EMAIL_SENDER) private readonly emailSender: EmailSender,
  ) {}

  /** Skips a job whose request was replaced by a newer one, or whose user is gone. */
  async send(job: SendPasswordResetJobData, now: Date): Promise<{ sent: boolean }> {
    const issued = await this.authService.issuePasswordResetToken(job, now);
    if (!issued) {
      return { sent: false };
    }

    const origin = this.config.webOrigin.replace(/\/$/, "");
    const { subject, html, text } = buildPasswordResetEmail({
      userName: issued.name,
      resetUrl: `${origin}/reset-password?token=${encodeURIComponent(issued.token)}`,
      ttlMinutes: this.config.passwordResetTtlMinutes,
    });

    const { id } = await this.emailSender.send({
      to: issued.email,
      subject,
      html,
      text,
      // One key per issued token: a retry creates a new token, so it must send a new e-mail.
      idempotencyKey: `password-reset:${job.userId}:${issued.expiresAt.getTime()}`,
    });
    this.logger.log(`Password reset e-mail ${id} sent to user ${job.userId}`);
    return { sent: true };
  }
}
