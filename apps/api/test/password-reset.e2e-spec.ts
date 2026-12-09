import { randomUUID } from "node:crypto";
import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import cookieParser from "cookie-parser";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { ANTHROPIC_CLIENT } from "../src/ai/ai.client";
import { EMAIL_SENDER, type EmailMessage } from "../src/notifications/email/email-sender";
import { PrismaService } from "../src/prisma/prisma.service";
import { pickCookie } from "./helpers";

/**
 * Forgot password -> e-mail -> reset, against real Postgres and Redis (the
 * BullMQ worker really runs). Only the e-mail sender is faked; the token is
 * read from the e-mail the way a user would get it.
 */
describe("Password reset (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let email: string;

  const send = jest.fn<Promise<{ id: string }>, [EmailMessage]>();
  const sentToUser = (): EmailMessage[] => send.mock.calls.map(([m]) => m).filter((m) => m.to === email);

  async function waitForEmails(count: number): Promise<EmailMessage[]> {
    for (let i = 0; i < 50 && sentToUser().length < count; i++) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return sentToUser();
  }

  function tokenFrom(message: EmailMessage): string {
    const match = /reset-password\?token=([A-Za-z0-9_-]{43})/.exec(message.text);
    if (!match) throw new Error("No reset link in the e-mail");
    return match[1]!;
  }

  /** Lets the next request through the 2-minute cooldown without waiting. */
  async function skipCooldown(): Promise<void> {
    await prisma.client.user.updateMany({
      where: { email },
      data: { passwordResetRequestedAt: new Date(Date.now() - 10 * 60 * 1000) },
    });
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ANTHROPIC_CLIENT)
      .useValue({})
      .overrideProvider(EMAIL_SENDER)
      .useValue({ send })
      .compile();
    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    await app.init();
    prisma = app.get(PrismaService);

    email = `${randomUUID()}@test.local`;
    await request(app.getHttpServer())
      .post("/auth/register")
      .send({ email, password: "old-password", name: "Reset User" })
      .expect(201);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    send.mockReset();
    send.mockResolvedValue({ id: `email-${randomUUID()}` });
  });

  it("answers the same for an unknown e-mail and sends nothing", async () => {
    const unknown = `${randomUUID()}@test.local`;
    const res = await request(app.getHttpServer())
      .post("/auth/forgot-password")
      .send({ email: unknown })
      .expect(202);

    expect(res.body).toEqual({ ok: true });
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(send.mock.calls.filter(([m]) => m.to === unknown)).toHaveLength(0);
  });

  it("rejects an invalid e-mail and a malformed token with 400", async () => {
    const server = app.getHttpServer();
    await request(server).post("/auth/forgot-password").send({ email: "not-an-email" }).expect(400);
    await request(server).post("/auth/reset-password").send({ token: "short", password: "new-password" }).expect(400);
  });

  it("resets the password with the e-mailed link, once, and logs out every session", async () => {
    const server = app.getHttpServer();
    const loginRes = await request(server).post("/auth/login").send({ email, password: "old-password" }).expect(200);
    const oldRefresh = pickCookie(loginRes.headers["set-cookie"], "refresh_token");

    // Mixed case and spaces: the schema normalises the address like login does.
    await request(server).post("/auth/forgot-password").send({ email: `  ${email.toUpperCase()} ` }).expect(202);
    const [message] = await waitForEmails(1);
    expect(message!.subject).toBe("Reset your Job Tracker password");
    const token = tokenFrom(message!);

    // A second request inside the cooldown sends nothing.
    await request(server).post("/auth/forgot-password").send({ email }).expect(202);
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(sentToUser()).toHaveLength(1);

    await request(server).post("/auth/reset-password").send({ token, password: "short" }).expect(400);
    await request(server).post("/auth/reset-password").send({ token, password: "new-password" }).expect(204);

    await request(server).post("/auth/login").send({ email, password: "old-password" }).expect(401);
    await request(server).post("/auth/login").send({ email, password: "new-password" }).expect(200);
    await request(server).post("/auth/refresh").set("Cookie", [oldRefresh]).expect(401);

    // The link works only once.
    await request(server).post("/auth/reset-password").send({ token, password: "third-password" }).expect(400);
  });

  it("invalidates the older link when a new one is requested", async () => {
    const server = app.getHttpServer();
    await skipCooldown();
    await request(server).post("/auth/forgot-password").send({ email }).expect(202);
    const first = tokenFrom((await waitForEmails(1))[0]!);

    await skipCooldown();
    await request(server).post("/auth/forgot-password").send({ email }).expect(202);
    const second = tokenFrom((await waitForEmails(2))[1]!);

    await request(server).post("/auth/reset-password").send({ token: first, password: "another-pass" }).expect(400);
    await request(server).post("/auth/reset-password").send({ token: second, password: "another-pass" }).expect(204);
  });

  it("rejects an expired link", async () => {
    const server = app.getHttpServer();
    await skipCooldown();
    await request(server).post("/auth/forgot-password").send({ email }).expect(202);
    const token = tokenFrom((await waitForEmails(1))[0]!);
    await prisma.client.user.updateMany({ where: { email }, data: { passwordResetExpiresAt: new Date(Date.now() - 1000) } });

    await request(server).post("/auth/reset-password").send({ token, password: "expired-pass" }).expect(400);
  });
});
