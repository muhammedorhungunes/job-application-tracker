import { randomUUID } from "node:crypto";
import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import cookieParser from "cookie-parser";
import request from "supertest";
import { ApplicationSchema, TagSchema, TagWithCountSchema } from "@job-tracker/types";
import { AppModule } from "../src/app.module";
import { pickCookie } from "./helpers";

/** Same prerequisites as applications.e2e-spec.ts (local Postgres + migrations). */
describe("Tags (e2e)", () => {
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

  async function createTag(cookie: string, name: string, color?: string): Promise<string> {
    const res = await request(app.getHttpServer()).post("/tags").set("Cookie", [cookie]).send({ name, color }).expect(201);
    return TagSchema.parse(res.body).id;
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
    await request(app.getHttpServer()).get("/tags").expect(401);
  });

  it("creates, renames, recolors and deletes tags", async () => {
    const server = app.getHttpServer();
    const createRes = await request(server).post("/tags").set("Cookie", [ownerCookie]).send({ name: "  Remote " }).expect(201);
    expect(createRes.body).toEqual({ id: expect.any(String), name: "Remote", color: "GRAY" });
    const id = createRes.body.id as string;

    // Same name in another case is a clash; the same user can't have two.
    await request(server).post("/tags").set("Cookie", [ownerCookie]).send({ name: "remote" }).expect(409);
    await request(server).post("/tags").set("Cookie", [ownerCookie]).send({ name: "" }).expect(400);
    await request(server).post("/tags").set("Cookie", [ownerCookie]).send({ name: "Pink", color: "MAUVE" }).expect(400);

    const patchRes = await request(server)
      .patch(`/tags/${id}`)
      .set("Cookie", [ownerCookie])
      .send({ name: "Remote first", color: "BLUE" })
      .expect(200);
    expect(patchRes.body).toEqual({ id, name: "Remote first", color: "BLUE" });

    await createTag(ownerCookie, "Dream job", "PINK");
    const listRes = await request(server).get("/tags").set("Cookie", [ownerCookie]).expect(200);
    expect(TagWithCountSchema.array().parse(listRes.body).map((tag) => tag.name)).toEqual(["Dream job", "Remote first"]);

    await request(server).delete(`/tags/${id}`).set("Cookie", [ownerCookie]).expect(204);
    await request(server).delete(`/tags/${id}`).set("Cookie", [ownerCookie]).expect(404);
    const afterDelete = await request(server).get("/tags").set("Cookie", [ownerCookie]).expect(200);
    expect(afterDelete.body.map((tag: { name: string }) => tag.name)).toEqual(["Dream job"]);

    // A deleted tag's name is free again.
    await createTag(ownerCookie, "Remote first");
  });

  it("keeps each user's tags apart", async () => {
    const server = app.getHttpServer();
    const id = await createTag(ownerCookie, `Private ${randomUUID().slice(0, 8)}`);

    await request(server).patch(`/tags/${id}`).set("Cookie", [otherUserCookie]).send({ color: "RED" }).expect(404);
    await request(server).delete(`/tags/${id}`).set("Cookie", [otherUserCookie]).expect(404);
    const otherList = await request(server).get("/tags").set("Cookie", [otherUserCookie]).expect(200);
    expect(otherList.body.some((tag: { id: string }) => tag.id === id)).toBe(false);

    // Another user's tag can't be put on an application either.
    await request(server)
      .post("/applications")
      .set("Cookie", [otherUserCookie])
      .send({ position: "Engineer", companyName: `E2E Co ${randomUUID()}`, tagIds: [id] })
      .expect(400);
  });

  it("tags applications, filters by tag and drops deleted tags", async () => {
    const server = app.getHttpServer();
    const referral = await createTag(ownerCookie, `Referral ${randomUUID().slice(0, 8)}`, "GREEN");
    const urgent = await createTag(ownerCookie, `Urgent ${randomUUID().slice(0, 8)}`, "RED");

    const createRes = await request(server)
      .post("/applications")
      .set("Cookie", [ownerCookie])
      .send({ position: "Engineer", companyName: `E2E Co ${randomUUID()}`, tagIds: [referral, referral] })
      .expect(201);
    const tagged = ApplicationSchema.parse(createRes.body);
    expect(tagged.tags.map((tag) => tag.id)).toEqual([referral]);

    const untagged = ApplicationSchema.parse(
      (
        await request(server)
          .post("/applications")
          .set("Cookie", [ownerCookie])
          .send({ position: "Engineer", companyName: `E2E Co ${randomUUID()}` })
          .expect(201)
      ).body,
    );
    expect(untagged.tags).toEqual([]);

    const patchRes = await request(server)
      .patch(`/applications/${tagged.id}`)
      .set("Cookie", [ownerCookie])
      .send({ tagIds: [urgent, referral] })
      .expect(200);
    expect(ApplicationSchema.parse(patchRes.body).tags.map((tag) => tag.id).sort()).toEqual([referral, urgent].sort());

    const filtered = await request(server).get(`/applications?tag=${urgent}`).set("Cookie", [ownerCookie]).expect(200);
    expect(ApplicationSchema.array().parse(filtered.body).map((a) => a.id)).toEqual([tagged.id]);

    const counts = TagWithCountSchema.array().parse(
      (await request(server).get("/tags").set("Cookie", [ownerCookie]).expect(200)).body,
    );
    expect(counts.find((tag) => tag.id === urgent)?.applicationCount).toBe(1);

    await request(server).delete(`/tags/${urgent}`).set("Cookie", [ownerCookie]).expect(204);
    const afterDelete = ApplicationSchema.parse(
      (await request(server).get(`/applications/${tagged.id}`).set("Cookie", [ownerCookie]).expect(200)).body,
    );
    expect(afterDelete.tags.map((tag) => tag.id)).toEqual([referral]);
    const filteredAfterDelete = await request(server).get(`/applications?tag=${urgent}`).set("Cookie", [ownerCookie]).expect(200);
    expect(filteredAfterDelete.body).toEqual([]);

    // A deleted tag can't be assigned again.
    await request(server)
      .patch(`/applications/${tagged.id}`)
      .set("Cookie", [ownerCookie])
      .send({ tagIds: [urgent] })
      .expect(400);

    await request(server).patch(`/applications/${tagged.id}`).set("Cookie", [ownerCookie]).send({ tagIds: [] }).expect(200);
    const cleared = await request(server).get(`/applications/${tagged.id}`).set("Cookie", [ownerCookie]).expect(200);
    expect(cleared.body.tags).toEqual([]);
  });
});
