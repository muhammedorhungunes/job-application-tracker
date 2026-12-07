import { randomUUID } from "node:crypto";
import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import cookieParser from "cookie-parser";
import request from "supertest";
import { CalendarFeedCreatedSchema, UserSettingsSchema } from "@job-tracker/types";
import { AppModule } from "../src/app.module";
import { pickCookie } from "./helpers";

/** Same prerequisites as applications.e2e-spec.ts (local Postgres + migrations). */
describe("Calendar feed (e2e)", () => {
  let app: INestApplication;
  let ownerCookie: string;
  let otherUserCookie: string;

  async function registerAndGetAccessCookie(): Promise<string> {
    const res = await request(app.getHttpServer())
      .post("/auth/register")
      .send({ email: `${randomUUID()}@test.local`, password: "password123", name: "E2E User" })
      .expect(201);
    return pickCookie(res.headers["set-cookie"], "access_token");
  }

  /** An application with one interview a day from now; returns the interview id. */
  async function scheduleInterview(cookie: string, daysFromNow: number): Promise<string> {
    const server = app.getHttpServer();
    const applicationRes = await request(server)
      .post("/applications")
      .set("Cookie", [cookie])
      .send({ position: "Engineer", companyName: `E2E Co ${randomUUID()}` })
      .expect(201);
    const scheduledAt = new Date(Date.now() + daysFromNow * 24 * 60 * 60 * 1000).toISOString();
    const interviewRes = await request(server)
      .post(`/applications/${applicationRes.body.id as string}/interviews`)
      .set("Cookie", [cookie])
      .send({ kind: "PHONE", scheduledAt })
      .expect(201);
    return interviewRes.body.id as string;
  }

  async function createFeed(cookie: string) {
    const res = await request(app.getHttpServer()).post("/calendar-feed").set("Cookie", [cookie]).expect(201);
    return CalendarFeedCreatedSchema.parse(res.body);
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    await app.init();

    ownerCookie = await registerAndGetAccessCookie();
    otherUserCookie = await registerAndGetAccessCookie();
  });

  afterAll(async () => {
    await app.close();
  });

  it("needs a session to create or revoke the link", async () => {
    await request(app.getHttpServer()).post("/calendar-feed").expect(401);
    await request(app.getHttpServer()).delete("/calendar-feed").expect(401);
  });

  it("serves the owner's interviews to a client without cookies, and nobody else's", async () => {
    const server = app.getHttpServer();
    const recent = await scheduleInterview(ownerCookie, -10);
    const upcoming = await scheduleInterview(ownerCookie, 3);
    const tooOld = await scheduleInterview(ownerCookie, -40);
    const foreign = await scheduleInterview(otherUserCookie, 2);

    const { token, createdAt } = await createFeed(ownerCookie);

    const res = await request(server).get(`/calendar-feed/${token}.ics`).expect(200);
    expect(res.headers["content-type"]).toBe("text/calendar; charset=utf-8");
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.text).toContain("X-WR-CALNAME:Job interviews");
    expect(res.text).toContain(`UID:interview-${upcoming}@`);
    expect(res.text).toContain(`UID:interview-${recent}@`);
    expect(res.text).not.toContain(`UID:interview-${tooOld}@`);
    expect(res.text).not.toContain(`UID:interview-${foreign}@`);

    const settings = await request(server).get("/settings").set("Cookie", [ownerCookie]).expect(200);
    expect(UserSettingsSchema.parse(settings.body).calendarFeedCreatedAt).toBe(createdAt);
  });

  it("stops serving the old link once a new one is created, and nothing after revoking", async () => {
    const server = app.getHttpServer();
    const first = await createFeed(ownerCookie);
    const second = await createFeed(ownerCookie);

    await request(server).get(`/calendar-feed/${first.token}.ics`).expect(404);
    await request(server).get(`/calendar-feed/${second.token}.ics`).expect(200);

    await request(server).delete("/calendar-feed").set("Cookie", [ownerCookie]).expect(204);
    await request(server).get(`/calendar-feed/${second.token}.ics`).expect(404);

    const settings = await request(server).get("/settings").set("Cookie", [ownerCookie]).expect(200);
    expect(UserSettingsSchema.parse(settings.body).calendarFeedCreatedAt).toBeNull();
  });

  it("answers unknown and malformed tokens with the same 404", async () => {
    const server = app.getHttpServer();
    await request(server).get(`/calendar-feed/${"A".repeat(43)}.ics`).expect(404);
    await request(server).get("/calendar-feed/short.ics").expect(404);
  });
});
