import { randomUUID } from "node:crypto";
import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import cookieParser from "cookie-parser";
import request from "supertest";
import { AccountExportSchema, CalendarFeedCreatedSchema } from "@job-tracker/types";
import { AppModule } from "../src/app.module";
import { ANTHROPIC_CLIENT } from "../src/ai/ai.client";
import { pickCookie } from "./helpers";

/** Data export and account deletion against a real Postgres. */
describe("Account (e2e)", () => {
  let app: INestApplication;

  async function register(email: string): Promise<{ access: string; refresh: string }> {
    const res = await request(app.getHttpServer())
      .post("/auth/register")
      .send({ email, password: "password123", name: "Account User" })
      .expect(201);
    return {
      access: pickCookie(res.headers["set-cookie"], "access_token"),
      refresh: pickCookie(res.headers["set-cookie"], "refresh_token"),
    };
  }

  async function createApplication(cookie: string, position: string): Promise<string> {
    const res = await request(app.getHttpServer())
      .post("/applications")
      .set("Cookie", [cookie])
      .send({ position, companyName: `E2E Co ${randomUUID()}`, salaryMin: "50000", salaryCurrency: "EUR", salaryPeriod: "YEAR" })
      .expect(201);
    return res.body.id as string;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ANTHROPIC_CLIENT)
      .useValue({})
      .compile();
    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it("needs a session", async () => {
    await request(app.getHttpServer()).get("/account/export").expect(401);
    await request(app.getHttpServer()).delete("/account").send({ password: "x" }).expect(401);
  });

  it("exports the user's applications with their details, including archived ones", async () => {
    const server = app.getHttpServer();
    const { access } = await register(`${randomUUID()}@test.local`);
    const otherUser = await register(`${randomUUID()}@test.local`);
    await createApplication(otherUser.access, "Someone else's");

    const activeId = await createApplication(access, "Active role");
    const archivedId = await createApplication(access, "Archived role");
    const base = `/applications/${activeId}`;
    await request(server).post(`${base}/notes`).set("Cookie", [access]).send({ text: "Great call" }).expect(201);
    await request(server)
      .post(`${base}/interviews`)
      .set("Cookie", [access])
      .send({ kind: "TECHNICAL", scheduledAt: "2099-01-05T10:00:00.000Z" })
      .expect(201);
    const kept = await request(server).post(`${base}/contacts`).set("Cookie", [access]).send({ name: "Jane" }).expect(201);
    const removed = await request(server).post(`${base}/contacts`).set("Cookie", [access]).send({ name: "Removed Person" }).expect(201);
    await request(server).delete(`${base}/contacts/${removed.body.id as string}`).set("Cookie", [access]).expect(204);
    await request(server)
      .post(`${base}/follow-ups`)
      .set("Cookie", [access])
      .send({ dueDate: "2099-01-10", note: "Ping Jane", contactId: kept.body.id })
      .expect(201);
    await request(server)
      .post(`${base}/attachments`)
      .set("Cookie", [access])
      .field("kind", "CV")
      .attach("file", Buffer.from("%PDF-1.7\n% export test\n"), "cv.pdf")
      .expect(201);
    await request(server).delete(`/applications/${archivedId}`).set("Cookie", [access]).expect(204);

    const res = await request(server).get("/account/export").set("Cookie", [access]).expect(200);

    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.headers["content-disposition"]).toMatch(/^attachment; filename="job-tracker-export-\d{4}-\d{2}-\d{2}\.json"$/);
    expect(res.text).not.toMatch(/passwordHash|TokenHash|PDF-1\.7/);
    const data = AccountExportSchema.parse(res.body);
    expect(data.applications.map((a) => a.position)).toEqual(["Active role", "Archived role"]);

    const [active, archived] = data.applications;
    expect(archived!.archivedAt).not.toBeNull();
    expect(active!.archivedAt).toBeNull();
    expect(active!.salaryMin).toBe("50000.00");
    expect(active!.history.map((h) => h.description)).toContain("Great call");
    expect(active!.interviews).toEqual([expect.objectContaining({ kind: "TECHNICAL", scheduledAt: "2099-01-05T10:00:00.000Z" })]);
    expect(active!.contacts.map((c) => c.name)).toEqual(["Jane"]);
    expect(active!.followUps).toEqual([expect.objectContaining({ dueDate: "2099-01-10", contactId: kept.body.id })]);
    expect(active!.attachments).toEqual([expect.objectContaining({ kind: "CV", fileName: "cv.pdf", contentType: "application/pdf" })]);
  });

  it("deletes the account with the password; the e-mail can register again", async () => {
    const server = app.getHttpServer();
    const email = `${randomUUID()}@test.local`;
    const { access, refresh } = await register(email);
    await createApplication(access, "Before deletion");
    const feed = CalendarFeedCreatedSchema.parse(
      (await request(server).post("/calendar-feed").set("Cookie", [access]).expect(201)).body,
    );

    await request(server).delete("/account").set("Cookie", [access]).send({ password: "wrong-password" }).expect(403);
    await request(server).get("/applications").set("Cookie", [access]).expect(200);

    const res = await request(server).delete("/account").set("Cookie", [access]).send({ password: "password123" }).expect(204);
    expect(res.headers["set-cookie"]).toEqual(
      expect.arrayContaining([expect.stringMatching(/^access_token=;/), expect.stringMatching(/^refresh_token=;/)]),
    );

    // The old session is dead at once, not after the access token's TTL.
    await request(server).get("/applications").set("Cookie", [access]).expect(401);
    await request(server).post("/auth/refresh").set("Cookie", [refresh]).expect(401);
    await request(server).post("/auth/login").send({ email, password: "password123" }).expect(401);
    await request(server).get(`/calendar-feed/${feed.token}.ics`).expect(404);

    const again = await register(email);
    const list = await request(server).get("/applications").set("Cookie", [again.access]).expect(200);
    expect(JSON.stringify(list.body)).not.toContain("Before deletion");
  });
});
