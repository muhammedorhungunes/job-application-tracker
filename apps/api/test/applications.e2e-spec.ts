import { randomUUID } from "node:crypto";
import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import cookieParser from "cookie-parser";
import request from "supertest";
import { ActivitySchema, ApplicationImportErrorSchema, ApplicationStatsSchema } from "@job-tracker/types";
import { AppModule } from "../src/app.module";
import { pickCookie } from "./helpers";

/**
 * Full CRUD lifecycle for /applications against a real (local) Postgres —
 * same prerequisites as auth.e2e-spec.ts (DATABASE_URL + migrations applied).
 */
describe("Applications (e2e)", () => {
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
    await request(app.getHttpServer()).get("/applications").expect(401);
  });

  it("rejects an invalid create body", async () => {
    await request(app.getHttpServer())
      .post("/applications")
      .set("Cookie", [ownerCookie])
      .send({ position: "" })
      .expect(400);
  });

  it("runs the full lifecycle: create -> list -> get -> patch -> delete -> get 404", async () => {
    const server = app.getHttpServer();

    const createRes = await request(server)
      .post("/applications")
      .set("Cookie", [ownerCookie])
      .send({
        position: "Backend Engineer",
        companyName: `E2E Co ${randomUUID()}`,
        url: "https://example.com/job",
        techStack: ["TypeScript"],
      })
      .expect(201);
    const id: string = createRes.body.id;
    expect(createRes.body).toEqual(
      expect.objectContaining({
        position: "Backend Engineer",
        status: "APPLIED",
        url: "https://example.com/job",
        techStack: ["TypeScript"],
      }),
    );

    const listRes = await request(server).get("/applications").set("Cookie", [ownerCookie]).expect(200);
    expect(listRes.body).toEqual([expect.objectContaining({ id })]);

    await request(server).get(`/applications/${id}`).set("Cookie", [ownerCookie]).expect(200);

    const patchRes = await request(server)
      .patch(`/applications/${id}`)
      .set("Cookie", [ownerCookie])
      .send({ status: "INTERVIEWING", url: null })
      .expect(200);
    expect(patchRes.body).toEqual(expect.objectContaining({ status: "INTERVIEWING", url: null }));

    await request(server).delete(`/applications/${id}`).set("Cookie", [ownerCookie]).expect(204);
    await request(server).get(`/applications/${id}`).set("Cookie", [ownerCookie]).expect(404);

    const listAfterDelete = await request(server).get("/applications").set("Cookie", [ownerCookie]).expect(200);
    expect(listAfterDelete.body).toEqual([]);
  });

  describe("salary and location", () => {
    // A fresh user, so the owner's list stays as the other tests expect it.
    let salaryUser: string;
    beforeAll(async () => {
      salaryUser = await registerAndGetAccessCookie();
    });

    it("stores them and returns amounts as exact two-place strings", async () => {
      const server = app.getHttpServer();

      const createRes = await request(server)
        .post("/applications")
        .set("Cookie", [salaryUser])
        .send({
          position: "Platform Engineer",
          companyName: `E2E Co ${randomUUID()}`,
          location: "Berlin",
          workMode: "HYBRID",
          salaryMin: "60000",
          salaryMax: "75000.5",
          salaryCurrency: "eur",
          salaryPeriod: "YEAR",
        })
        .expect(201);
      expect(createRes.body).toEqual(
        expect.objectContaining({
          location: "Berlin",
          workMode: "HYBRID",
          salaryMin: "60000.00",
          salaryMax: "75000.50",
          salaryCurrency: "EUR",
          salaryPeriod: "YEAR",
        }),
      );
      const id: string = createRes.body.id;

      // A partial patch is checked against the stored minimum.
      await request(server)
        .patch(`/applications/${id}`)
        .set("Cookie", [salaryUser])
        .send({ salaryMax: "50000" })
        .expect(400);

      const clearRes = await request(server)
        .patch(`/applications/${id}`)
        .set("Cookie", [salaryUser])
        .send({ salaryMin: null, salaryMax: null, workMode: null })
        .expect(200);
      expect(clearRes.body).toEqual(
        expect.objectContaining({
          location: "Berlin",
          workMode: null,
          salaryMin: null,
          salaryMax: null,
          salaryCurrency: null,
          salaryPeriod: null,
        }),
      );
    });

    it("rejects a salary without a currency, a reversed range and a malformed amount", async () => {
      const server = app.getHttpServer();
      const base = { position: "Engineer", companyName: `E2E Co ${randomUUID()}` };

      for (const salary of [
        { salaryMin: "50000", salaryPeriod: "YEAR" },
        { salaryMin: "80000", salaryMax: "60000", salaryCurrency: "EUR", salaryPeriod: "YEAR" },
        { salaryMin: "60,000", salaryCurrency: "EUR", salaryPeriod: "YEAR" },
      ]) {
        await request(server)
          .post("/applications")
          .set("Cookie", [salaryUser])
          .send({ ...base, ...salary })
          .expect(400);
      }
    });
  });

  it("hides one user's application from another user", async () => {
    const server = app.getHttpServer();

    const createRes = await request(server)
      .post("/applications")
      .set("Cookie", [ownerCookie])
      .send({ position: "Frontend Engineer", companyName: `E2E Co ${randomUUID()}` })
      .expect(201);
    const id: string = createRes.body.id;

    await request(server).get(`/applications/${id}`).set("Cookie", [otherUserCookie]).expect(404);
    await request(server)
      .patch(`/applications/${id}`)
      .set("Cookie", [otherUserCookie])
      .send({ status: "OFFER" })
      .expect(404);
    await request(server).delete(`/applications/${id}`).set("Cookie", [otherUserCookie]).expect(404);

    const otherList = await request(server).get("/applications").set("Cookie", [otherUserCookie]).expect(200);
    expect(otherList.body).toEqual([]);
  });

  describe("GET /applications/stats", () => {
    it("rejects requests without an access token", async () => {
      await request(app.getHttpServer()).get("/applications/stats").expect(401);
    });

    it("summarizes only the caller's non-deleted applications", async () => {
      const server = app.getHttpServer();
      // Fresh users: the shared ones above already own applications.
      const statsUser = await registerAndGetAccessCookie();
      const bystander = await registerAndGetAccessCookie();

      async function create(cookie: string, body: Record<string, unknown>): Promise<string> {
        const res = await request(server)
          .post("/applications")
          .set("Cookie", [cookie])
          .send({ position: "Engineer", companyName: `E2E Co ${randomUUID()}`, ...body })
          .expect(201);
        return res.body.id as string;
      }

      await create(statsUser, {});
      await create(statsUser, { status: "INTERVIEWING" });
      await create(statsUser, { status: "OFFER" });
      const deletedId = await create(statsUser, { status: "REJECTED" });
      await request(server).delete(`/applications/${deletedId}`).set("Cookie", [statsUser]).expect(204);
      await create(bystander, { status: "REJECTED" });

      const res = await request(server).get("/applications/stats").set("Cookie", [statsUser]).expect(200);
      const stats = ApplicationStatsSchema.parse(res.body);

      expect(stats.total).toBe(3);
      expect(stats.byStatus).toEqual({ APPLIED: 1, INTERVIEWING: 1, OFFER: 1, REJECTED: 0, WITHDRAWN: 0 });
      expect(stats.weekly.at(-1)!.count).toBe(3);
      expect(stats.conversion.interviewRate).toBeCloseTo(2 / 3);
      expect(stats.conversion.offerFromInterviewRate).toBe(0.5);
      // Everything was just created, so nothing is stale yet.
      expect(stats.stale.count).toBe(0);
    });

    it("counts statuses an application passed through, not only its current one", async () => {
      const server = app.getHttpServer();
      const statsUser = await registerAndGetAccessCookie();

      const createRes = await request(server)
        .post("/applications")
        .set("Cookie", [statsUser])
        .send({ position: "Engineer", companyName: `E2E Co ${randomUUID()}`, status: "INTERVIEWING" })
        .expect(201);
      await request(server)
        .patch(`/applications/${createRes.body.id}`)
        .set("Cookie", [statsUser])
        .send({ status: "REJECTED" })
        .expect(200);

      const res = await request(server).get("/applications/stats").set("Cookie", [statsUser]).expect(200);
      const stats = ApplicationStatsSchema.parse(res.body);

      expect(stats.byStatus.REJECTED).toBe(1);
      expect(stats.conversion.interviewRate).toBe(1);
      expect(stats.conversion.offerRate).toBe(0);
    });
  });

  describe("GET /applications/:id/activities", () => {
    it("records creation and each real status change, newest first", async () => {
      const server = app.getHttpServer();
      const createRes = await request(server)
        .post("/applications")
        .set("Cookie", [ownerCookie])
        .send({ position: "Engineer", companyName: `E2E Co ${randomUUID()}` })
        .expect(201);
      const id: string = createRes.body.id;

      for (const status of ["INTERVIEWING", "INTERVIEWING", "OFFER"]) {
        await request(server).patch(`/applications/${id}`).set("Cookie", [ownerCookie]).send({ status }).expect(200);
      }
      // Non-status edits don't add entries either.
      await request(server).patch(`/applications/${id}`).set("Cookie", [ownerCookie]).send({ notes: "Hi" }).expect(200);

      const res = await request(server).get(`/applications/${id}/activities`).set("Cookie", [ownerCookie]).expect(200);
      const activities = ActivitySchema.array().parse(res.body);

      // The repeated INTERVIEWING was a no-op, so 3 entries, not 4.
      expect(activities.map(({ type, fromStatus, toStatus }) => ({ type, fromStatus, toStatus }))).toEqual([
        { type: "STATUS_CHANGE", fromStatus: "INTERVIEWING", toStatus: "OFFER" },
        { type: "STATUS_CHANGE", fromStatus: "APPLIED", toStatus: "INTERVIEWING" },
        { type: "APPLICATION_CREATED", fromStatus: null, toStatus: "APPLIED" },
      ]);
    });

    it("returns 404 for another user's application", async () => {
      const server = app.getHttpServer();
      const createRes = await request(server)
        .post("/applications")
        .set("Cookie", [ownerCookie])
        .send({ position: "Engineer", companyName: `E2E Co ${randomUUID()}` })
        .expect(201);

      await request(server)
        .get(`/applications/${createRes.body.id}/activities`)
        .set("Cookie", [otherUserCookie])
        .expect(404);
    });
  });

  describe("notes", () => {
    async function createApplication(): Promise<{ id: string; updatedAt: string }> {
      const res = await request(app.getHttpServer())
        .post("/applications")
        .set("Cookie", [ownerCookie])
        .send({ position: "Engineer", companyName: `E2E Co ${randomUUID()}` })
        .expect(201);
      return res.body as { id: string; updatedAt: string };
    }

    it("adds a note to the timeline, bumps updatedAt, and deletes it again", async () => {
      const server = app.getHttpServer();
      const created = await createApplication();

      const noteRes = await request(server)
        .post(`/applications/${created.id}/notes`)
        .set("Cookie", [ownerCookie])
        .send({ text: "  Called the recruiter  " })
        .expect(201);
      const note = ActivitySchema.parse(noteRes.body);
      expect(note).toEqual(expect.objectContaining({ type: "NOTE", description: "Called the recruiter" }));

      const appRes = await request(server).get(`/applications/${created.id}`).set("Cookie", [ownerCookie]).expect(200);
      expect(new Date(appRes.body.updatedAt).getTime()).toBeGreaterThan(new Date(created.updatedAt).getTime());

      let activities = await request(server)
        .get(`/applications/${created.id}/activities`)
        .set("Cookie", [ownerCookie])
        .expect(200);
      expect(activities.body.map((a: { type: string }) => a.type)).toEqual(["NOTE", "APPLICATION_CREATED"]);

      await request(server)
        .delete(`/applications/${created.id}/notes/${note.id}`)
        .set("Cookie", [ownerCookie])
        .expect(204);
      activities = await request(server)
        .get(`/applications/${created.id}/activities`)
        .set("Cookie", [ownerCookie])
        .expect(200);
      expect(activities.body.map((a: { type: string }) => a.type)).toEqual(["APPLICATION_CREATED"]);

      // Already deleted.
      await request(server)
        .delete(`/applications/${created.id}/notes/${note.id}`)
        .set("Cookie", [ownerCookie])
        .expect(404);
    });

    it("won't delete system history through the notes route", async () => {
      const server = app.getHttpServer();
      const created = await createApplication();
      const activities = await request(server)
        .get(`/applications/${created.id}/activities`)
        .set("Cookie", [ownerCookie])
        .expect(200);

      await request(server)
        .delete(`/applications/${created.id}/notes/${activities.body[0].id}`)
        .set("Cookie", [ownerCookie])
        .expect(404);
    });

    it("rejects an empty note and hides notes from other users", async () => {
      const server = app.getHttpServer();
      const created = await createApplication();

      await request(server)
        .post(`/applications/${created.id}/notes`)
        .set("Cookie", [ownerCookie])
        .send({ text: "   " })
        .expect(400);
      await request(server)
        .post(`/applications/${created.id}/notes`)
        .set("Cookie", [otherUserCookie])
        .send({ text: "Not mine" })
        .expect(404);
    });
  });

  describe("filters and tech stack options", () => {
    // A fresh user so the owner's applications from other tests don't leak in.
    let cookie: string;
    const tag = randomUUID().slice(0, 8);
    const ids: Record<string, string> = {};

    async function create(key: string, body: Record<string, unknown>): Promise<void> {
      const res = await request(app.getHttpServer())
        .post("/applications")
        .set("Cookie", [cookie])
        .send({ position: "Engineer", companyName: `Co ${tag} ${key}`, ...body })
        .expect(201);
      ids[key] = res.body.id;
    }

    async function list(query: string): Promise<string[]> {
      const res = await request(app.getHttpServer()).get(`/applications?${query}`).set("Cookie", [cookie]).expect(200);
      return (res.body as { id: string }[]).map((a) => a.id).sort();
    }

    const pick = (...keys: string[]) => keys.map((key) => ids[key]!).sort();

    beforeAll(async () => {
      cookie = await registerAndGetAccessCookie();
      await create("frontend", {
        position: "Frontend Developer",
        companyName: `Globex ${tag}`,
        techStack: ["React", "TypeScript"],
        appliedAt: "2026-09-15T10:00:00.000Z",
        location: `Berlin ${tag}`,
        workMode: "REMOTE",
      });
      await create("backend", {
        position: "Backend Engineer",
        status: "INTERVIEWING",
        techStack: ["Go"],
        appliedAt: "2026-10-31T23:30:00.000Z",
        location: `Hamburg ${tag}`,
        workMode: "HYBRID",
      });
      // No appliedAt: the date filter falls back to createdAt (today).
      await create("undated", { position: "Platform Engineer", status: "OFFER", techStack: ["react"] });
    });

    describe("salary", () => {
      const salary = (currency: string, period: string, min?: string, max?: string) => ({
        companyName: `Salary ${tag} ${currency} ${period} ${min ?? "-"} ${max ?? "-"}`,
        salaryCurrency: currency,
        salaryPeriod: period,
        ...(min ? { salaryMin: min } : {}),
        ...(max ? { salaryMax: max } : {}),
      });
      // Separate user, so these don't show up in the other filter tests.
      let salaryCookie: string;
      const salaryIds: Record<string, string> = {};

      async function salaryList(query: string): Promise<string[]> {
        const res = await request(app.getHttpServer())
          .get(`/applications?${query}`)
          .set("Cookie", [salaryCookie])
          .expect(200);
        return (res.body as { id: string }[]).map((a) => a.id).sort();
      }
      const salaryPick = (...keys: string[]) => keys.map((key) => salaryIds[key]!).sort();

      beforeAll(async () => {
        salaryCookie = await registerAndGetAccessCookie();
        const bodies: Record<string, Record<string, unknown>> = {
          range: salary("EUR", "YEAR", "55000", "65000"),
          minOnly: salary("EUR", "YEAR", "70000"),
          maxOnly: salary("EUR", "YEAR", undefined, "50000"),
          monthly: salary("EUR", "MONTH", "5000", "6000"),
          dollars: salary("USD", "YEAR", "90000", "120000"),
          none: { companyName: `Salary ${tag} none` },
        };
        for (const [key, body] of Object.entries(bodies)) {
          const res = await request(app.getHttpServer())
            .post("/applications")
            .set("Cookie", [salaryCookie])
            .send({ position: "Engineer", ...body })
            .expect(201);
          salaryIds[key] = res.body.id;
        }
      });

      it("filters by currency and period alone", async () => {
        expect(await salaryList("salaryCurrency=eur")).toEqual(salaryPick("range", "minOnly", "maxOnly", "monthly"));
        expect(await salaryList("salaryPeriod=MONTH")).toEqual(salaryPick("monthly"));
      });

      it("matches ranges that overlap the amounts", async () => {
        const unit = "salaryCurrency=EUR&salaryPeriod=YEAR";
        expect(await salaryList(`${unit}&salaryAtLeast=60000`)).toEqual(salaryPick("range", "minOnly"));
        expect(await salaryList(`${unit}&salaryAtLeast=65000.01`)).toEqual(salaryPick("minOnly"));
        expect(await salaryList(`${unit}&salaryAtMost=55000`)).toEqual(salaryPick("range", "maxOnly"));
        expect(await salaryList(`${unit}&salaryAtLeast=66000&salaryAtMost=69000`)).toEqual([]);
        expect(await salaryList(`${unit}&salaryAtLeast=50000&salaryAtMost=70000`)).toEqual(
          salaryPick("range", "minOnly", "maxOnly"),
        );
      });

      it("ignores empty salary fields", async () => {
        expect(await salaryList("salaryCurrency=&salaryPeriod=&salaryAtLeast=&salaryAtMost=")).toHaveLength(6);
      });

      it("rejects an amount without currency and period, or a reversed range", async () => {
        const server = app.getHttpServer();
        for (const query of [
          "salaryAtLeast=60000",
          "salaryAtLeast=60000&salaryCurrency=EUR",
          "salaryAtMost=60000&salaryPeriod=YEAR",
          "salaryCurrency=EUR&salaryPeriod=YEAR&salaryAtLeast=70000&salaryAtMost=60000",
          "salaryCurrency=EURO",
          "salaryCurrency=EUR&salaryPeriod=YEAR&salaryAtLeast=abc",
        ]) {
          await request(server).get(`/applications?${query}`).set("Cookie", [salaryCookie]).expect(400);
        }
      });
    });

    it("lists everything without filters", async () => {
      expect(await list("")).toEqual(pick("frontend", "backend", "undated"));
    });

    it("searches position and company name case-insensitively", async () => {
      expect(await list("q=frontend")).toEqual(pick("frontend"));
      expect(await list(`q=GLOBEX%20${tag}`)).toEqual(pick("frontend"));
      expect(await list("q=engineer")).toEqual(pick("backend", "undated"));
    });

    it("searches the location too", async () => {
      expect(await list(`q=berlin%20${tag}`)).toEqual(pick("frontend"));
      expect(await list(`q=${tag}`)).toEqual(pick("frontend", "backend", "undated"));
    });

    it("filters by work mode", async () => {
      expect(await list("workMode=REMOTE")).toEqual(pick("frontend"));
      expect(await list("workMode=HYBRID")).toEqual(pick("backend"));
      expect(await list("workMode=ONSITE")).toEqual([]);
    });

    it("treats LIKE wildcards in the search literally", async () => {
      expect(await list("q=%25")).toEqual([]);
      expect(await list("q=_")).toEqual([]);
    });

    it("filters by one or more statuses", async () => {
      expect(await list("status=OFFER")).toEqual(pick("undated"));
      expect(await list("status=APPLIED&status=INTERVIEWING")).toEqual(pick("frontend", "backend"));
    });

    it("filters by an exact tech stack entry", async () => {
      expect(await list("tech=React")).toEqual(pick("frontend"));
      expect(await list("tech=react")).toEqual(pick("undated"));
    });

    it("filters by inclusive UTC days, falling back to createdAt", async () => {
      expect(await list("from=2026-09-01&to=2026-10-31")).toEqual(pick("frontend", "backend"));
      expect(await list("from=2026-11-01&to=2026-11-01")).toEqual([]);
      const today = new Date().toISOString().slice(0, 10);
      expect(await list(`from=${today}`)).toEqual(pick("undated"));
    });

    it("combines filters with AND and ignores empty form fields", async () => {
      expect(await list("q=engineer&status=OFFER&tech=&workMode=&from=&to=")).toEqual(pick("undated"));
      expect(await list("q=engineer&workMode=HYBRID")).toEqual(pick("backend"));
    });

    it("rejects invalid filters", async () => {
      const server = app.getHttpServer();
      for (const query of ["status=NOPE", "workMode=OFFICE", "from=2026-02-31", "from=2026-11-02&to=2026-11-01"]) {
        await request(server).get(`/applications?${query}`).set("Cookie", [cookie]).expect(400);
      }
    });

    it("doesn't return other users' applications", async () => {
      const res = await request(app.getHttpServer())
        .get(`/applications?q=${tag}`)
        .set("Cookie", [otherUserCookie])
        .expect(200);
      expect(res.body).toEqual([]);
    });

    it("returns distinct tech stack entries for the user only", async () => {
      const res = await request(app.getHttpServer()).get("/applications/tech-stack").set("Cookie", [cookie]).expect(200);
      expect(res.body).toEqual(["Go", "react", "React", "TypeScript"]);
    });
  });

  describe("CSV import / export", () => {
    let cookie: string;
    const company = `CSV Co ${randomUUID()}`;
    const csv = [
      "position,company,status,appliedAt,techStack,location,workMode,salaryMin,salaryMax,salaryCurrency,salaryPeriod,notes",
      `Backend Engineer,${company},interviewing,2026-11-02,Go; Rust,Berlin,hybrid,60000,75000.5,eur,year,"Recruiter said: ""next week"""`,
      `Frontend Engineer,${company},,,,,,,,,,=1+1`,
    ].join("\r\n");

    beforeAll(async () => {
      cookie = await registerAndGetAccessCookie();
    });

    it("requires an access token", async () => {
      const server = app.getHttpServer();
      await request(server).get("/applications/export").expect(401);
      await request(server).post("/applications/import").send({ csv }).expect(401);
    });

    it("rejects an invalid file with row errors and saves nothing", async () => {
      const server = app.getHttpServer();
      const res = await request(server)
        .post("/applications/import")
        .set("Cookie", [cookie])
        .send({ csv: `${csv}\r\n,${company},MAYBE,,,` })
        .expect(400);
      const body = ApplicationImportErrorSchema.parse(res.body);
      expect(body.rows).toEqual([{ row: 4, messages: expect.arrayContaining(["position: Required"]) }]);

      const list = await request(server).get("/applications").set("Cookie", [cookie]).expect(200);
      expect(list.body).toEqual([]);
    });

    it("imports a file, then skips the same rows on a second upload", async () => {
      const server = app.getHttpServer();
      const first = await request(server).post("/applications/import").set("Cookie", [cookie]).send({ csv }).expect(200);
      expect(first.body).toEqual({ imported: 2, skippedDuplicates: 0 });

      const second = await request(server).post("/applications/import").set("Cookie", [cookie]).send({ csv }).expect(200);
      expect(second.body).toEqual({ imported: 0, skippedDuplicates: 2 });

      const list = await request(server).get("/applications").set("Cookie", [cookie]).expect(200);
      expect(list.body).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            position: "Backend Engineer",
            status: "INTERVIEWING",
            appliedAt: "2026-11-02T00:00:00.000Z",
            techStack: ["Go", "Rust"],
            notes: 'Recruiter said: "next week"',
            location: "Berlin",
            workMode: "HYBRID",
            salaryMin: "60000.00",
            salaryMax: "75000.50",
            salaryCurrency: "EUR",
            salaryPeriod: "YEAR",
          }),
          expect.objectContaining({ position: "Frontend Engineer", status: "APPLIED", notes: "=1+1" }),
        ]),
      );
      const activities = await request(server)
        .get(`/applications/${list.body[0].id}/activities`)
        .set("Cookie", [cookie])
        .expect(200);
      expect(activities.body[0].description).toMatch(/^Imported as /);
    });

    it("exports the user's applications, honouring filters, and re-imports as all duplicates", async () => {
      const server = app.getHttpServer();
      const res = await request(server).get("/applications/export").set("Cookie", [cookie]).expect(200);
      expect(res.headers["content-type"]).toMatch(/^text\/csv/);
      expect(res.headers["content-disposition"]).toMatch(/^attachment; filename="applications-\d{4}-\d{2}-\d{2}\.csv"$/);
      expect(res.text).toContain("Backend Engineer");
      expect(res.text).toContain("'=1+1");
      expect(res.text).toContain("Berlin,HYBRID,60000.00,75000.50,EUR,YEAR");

      const filtered = await request(server)
        .get("/applications/export?status=INTERVIEWING")
        .set("Cookie", [cookie])
        .expect(200);
      expect(filtered.text).toContain("Backend Engineer");
      expect(filtered.text).not.toContain("Frontend Engineer");

      const reimport = await request(server)
        .post("/applications/import")
        .set("Cookie", [cookie])
        .send({ csv: res.text })
        .expect(200);
      expect(reimport.body).toEqual({ imported: 0, skippedDuplicates: 2 });

      const other = await request(server).get("/applications/export").set("Cookie", [otherUserCookie]).expect(200);
      expect(other.text).not.toContain(company);
    });
  });

  describe("archive and restore", () => {
    let cookie: string;

    beforeAll(async () => {
      cookie = await registerAndGetAccessCookie();
    });

    it("archives on DELETE, lists it as archived, and restores it with history", async () => {
      const server = app.getHttpServer();
      const created = await request(server)
        .post("/applications")
        .set("Cookie", [cookie])
        .send({ position: "Archivist", companyName: `Archive Co ${randomUUID()}` })
        .expect(201);
      const id: string = created.body.id;

      await request(server).delete(`/applications/${id}`).set("Cookie", [cookie]).expect(204);
      expect((await request(server).get("/applications").set("Cookie", [cookie]).expect(200)).body).toEqual([]);
      await request(server).get(`/applications/${id}`).set("Cookie", [cookie]).expect(404);

      const archived = await request(server).get("/applications/archived").set("Cookie", [cookie]).expect(200);
      expect(archived.body).toEqual([
        expect.objectContaining({ id, position: "Archivist", archivedAt: expect.any(String) }),
      ]);

      // Other users can neither see nor restore it.
      const other = await request(server).get("/applications/archived").set("Cookie", [otherUserCookie]).expect(200);
      expect(other.body).not.toEqual(expect.arrayContaining([expect.objectContaining({ id })]));
      await request(server).post(`/applications/${id}/restore`).set("Cookie", [otherUserCookie]).expect(404);

      const restored = await request(server).post(`/applications/${id}/restore`).set("Cookie", [cookie]).expect(200);
      expect(restored.body).toEqual(expect.objectContaining({ id, position: "Archivist" }));
      await request(server).post(`/applications/${id}/restore`).set("Cookie", [cookie]).expect(404);

      expect((await request(server).get("/applications/archived").set("Cookie", [cookie]).expect(200)).body).toEqual([]);
      expect((await request(server).get("/applications").set("Cookie", [cookie]).expect(200)).body).toEqual([
        expect.objectContaining({ id }),
      ]);

      const activities = await request(server).get(`/applications/${id}/activities`).set("Cookie", [cookie]).expect(200);
      expect(activities.body.map((a: { type: string }) => a.type)).toEqual(["RESTORED", "ARCHIVED", "APPLICATION_CREATED"]);
    });

    it("404s restoring an application that isn't archived", async () => {
      const server = app.getHttpServer();
      const created = await request(server)
        .post("/applications")
        .set("Cookie", [cookie])
        .send({ position: "Active", companyName: `Archive Co ${randomUUID()}` })
        .expect(201);
      await request(server).post(`/applications/${created.body.id}/restore`).set("Cookie", [cookie]).expect(404);
    });
  });
});
