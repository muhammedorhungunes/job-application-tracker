import { randomUUID } from "node:crypto";
import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import cookieParser from "cookie-parser";
import request from "supertest";
import { ActivitySchema, ApplicationSchema, AttachmentSchema, ATTACHMENT_MAX_BYTES } from "@job-tracker/types";
import { AppModule } from "../src/app.module";
import { pickCookie } from "./helpers";

/** Collects a response body as raw bytes instead of letting supertest parse it. */
function binaryParser(res: NodeJS.ReadableStream, callback: (error: Error | null, body: Buffer) => void): void {
  const chunks: Buffer[] = [];
  res.on("data", (chunk: Buffer) => chunks.push(chunk));
  res.on("end", () => callback(null, Buffer.concat(chunks)));
}

/** Same prerequisites as applications.e2e-spec.ts (local Postgres + migrations). */
describe("Attachments (e2e)", () => {
  let app: INestApplication;
  let ownerCookie: string;
  let otherUserCookie: string;

  const pdf = Buffer.from("%PDF-1.7\n% test file\n");

  async function registerAndGetAccessCookie(): Promise<string> {
    const res = await request(app.getHttpServer())
      .post("/auth/register")
      .send({ email: `${randomUUID()}@test.local`, password: "password123", name: "E2E User" })
      .expect(201);
    return pickCookie(res.headers["set-cookie"], "access_token");
  }

  async function createApplication(): Promise<string> {
    const res = await request(app.getHttpServer())
      .post("/applications")
      .set("Cookie", [ownerCookie])
      .send({ position: "Engineer", companyName: `E2E Co ${randomUUID()}` })
      .expect(201);
    return res.body.id as string;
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

  it("rejects requests without an access token", async () => {
    await request(app.getHttpServer()).get("/applications/some-id/attachments").expect(401);
  });

  it("uploads, lists, downloads and removes an attachment without touching the application", async () => {
    const server = app.getHttpServer();
    const applicationId = await createApplication();
    const base = `/applications/${applicationId}/attachments`;
    const before = ApplicationSchema.parse(
      (await request(server).get(`/applications/${applicationId}`).set("Cookie", [ownerCookie]).expect(200)).body,
    );

    const createRes = await request(server)
      .post(base)
      .set("Cookie", [ownerCookie])
      .field("kind", "CV")
      .attach("file", pdf, { filename: "Lebenslauf Müller.pdf", contentType: "text/html" })
      .expect(201);
    const attachment = AttachmentSchema.parse(createRes.body);
    // The browser's content type is ignored; the bytes decide.
    expect(attachment).toEqual(
      expect.objectContaining({
        kind: "CV",
        fileName: "Lebenslauf Müller.pdf",
        contentType: "application/pdf",
        sizeBytes: pdf.length,
      }),
    );

    const listRes = await request(server).get(base).set("Cookie", [ownerCookie]).expect(200);
    expect(AttachmentSchema.array().parse(listRes.body).map((a) => a.id)).toEqual([attachment.id]);

    const downloadRes = await request(server)
      .get(`${base}/${attachment.id}/download`)
      .set("Cookie", [ownerCookie])
      .buffer(true)
      .parse(binaryParser)
      .expect(200);
    expect((downloadRes.body as Buffer).equals(pdf)).toBe(true);
    expect(downloadRes.headers["content-type"]).toBe("application/pdf");
    expect(downloadRes.headers["content-disposition"]).toBe(
      `attachment; filename="Lebenslauf M_ller.pdf"; filename*=UTF-8''Lebenslauf%20M%C3%BCller.pdf`,
    );
    expect(downloadRes.headers["x-content-type-options"]).toBe("nosniff");

    await request(server).delete(`${base}/${attachment.id}`).set("Cookie", [ownerCookie]).expect(204);
    expect((await request(server).get(base).set("Cookie", [ownerCookie]).expect(200)).body).toEqual([]);
    await request(server).get(`${base}/${attachment.id}/download`).set("Cookie", [ownerCookie]).expect(404);
    await request(server).delete(`${base}/${attachment.id}`).set("Cookie", [ownerCookie]).expect(404);

    // Like contacts: no timeline entries, no stale-reminder reset.
    const after = ApplicationSchema.parse(
      (await request(server).get(`/applications/${applicationId}`).set("Cookie", [ownerCookie]).expect(200)).body,
    );
    expect(after.updatedAt).toBe(before.updatedAt);
    const activities = ActivitySchema.array().parse(
      (await request(server).get(`/applications/${applicationId}/activities`).set("Cookie", [ownerCookie]).expect(200))
        .body,
    );
    expect(activities.map((a) => a.type)).toEqual(["APPLICATION_CREATED"]);
  });

  it("validates the upload", async () => {
    const server = app.getHttpServer();
    const base = `/applications/${await createApplication()}/attachments`;

    // No file
    await request(server).post(base).set("Cookie", [ownerCookie]).field("kind", "CV").expect(400);
    // Bad kind
    await request(server)
      .post(base)
      .set("Cookie", [ownerCookie])
      .field("kind", "PHOTO")
      .attach("file", pdf, "cv.pdf")
      .expect(400);
    // Bytes don't match the extension
    await request(server)
      .post(base)
      .set("Cookie", [ownerCookie])
      .field("kind", "OTHER")
      .attach("file", Buffer.from("MZ\x90\x00"), "setup.pdf")
      .expect(400);
    // Not an accepted type
    await request(server)
      .post(base)
      .set("Cookie", [ownerCookie])
      .field("kind", "OTHER")
      .attach("file", Buffer.from("<script>alert(1)</script>"), "page.html")
      .expect(400);
    // Too large
    await request(server)
      .post(base)
      .set("Cookie", [ownerCookie])
      .field("kind", "CV")
      .attach("file", Buffer.concat([pdf, Buffer.alloc(ATTACHMENT_MAX_BYTES)]), "big.pdf")
      .expect(413);

    expect((await request(server).get(base).set("Cookie", [ownerCookie]).expect(200)).body).toEqual([]);
  });

  it("hides attachments from other users", async () => {
    const server = app.getHttpServer();
    const base = `/applications/${await createApplication()}/attachments`;
    const created = await request(server)
      .post(base)
      .set("Cookie", [ownerCookie])
      .field("kind", "CV")
      .attach("file", pdf, "cv.pdf")
      .expect(201);

    await request(server).get(base).set("Cookie", [otherUserCookie]).expect(404);
    await request(server)
      .post(base)
      .set("Cookie", [otherUserCookie])
      .field("kind", "CV")
      .attach("file", pdf, "cv.pdf")
      .expect(404);
    await request(server).get(`${base}/${created.body.id}/download`).set("Cookie", [otherUserCookie]).expect(404);
    await request(server).delete(`${base}/${created.body.id}`).set("Cookie", [otherUserCookie]).expect(404);

    const listRes = await request(server).get(base).set("Cookie", [ownerCookie]).expect(200);
    expect(listRes.body.map((a: { fileName: string }) => a.fileName)).toEqual(["cv.pdf"]);
  });
});
