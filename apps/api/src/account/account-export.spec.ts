import { Prisma } from "@prisma/client";
import { AccountExportSchema } from "@job-tracker/types";
import { toAccountExport } from "./account-export";
import type { AccountExportRow } from "./account.repository";

const at = (iso: string) => new Date(iso);

function application(overrides: Partial<AccountExportRow["applications"][number]> = {}): AccountExportRow["applications"][number] {
  return {
    id: "app-1",
    position: "Backend Engineer",
    status: "INTERVIEWING",
    company: { name: "Acme", website: null },
    source: null,
    url: null,
    appliedAt: at("2026-11-01T00:00:00.000Z"),
    notes: null,
    techStack: ["TypeScript"],
    tags: [{ name: "Referral" }],
    location: "Berlin",
    workMode: "HYBRID",
    salaryMin: new Prisma.Decimal("60000"),
    salaryMax: null,
    salaryCurrency: "EUR",
    salaryPeriod: "YEAR",
    createdAt: at("2026-11-01T09:00:00.000Z"),
    updatedAt: at("2026-11-02T09:00:00.000Z"),
    deletedAt: null,
    activities: [
      { type: "NOTE", description: "Call went well", fromStatus: null, toStatus: null, createdAt: at("2026-11-02T09:00:00.000Z") },
    ],
    interviews: [{ kind: "PHONE", scheduledAt: at("2026-11-05T13:00:00.000Z"), notes: null, createdAt: at("2026-11-02T10:00:00.000Z") }],
    contacts: [
      {
        id: "contact-1",
        name: "Jane",
        role: null,
        email: "jane@acme.test",
        phone: null,
        linkedinUrl: null,
        notes: null,
        createdAt: at("2026-11-02T11:00:00.000Z"),
      },
    ],
    followUps: [
      { dueDate: at("2026-11-10T00:00:00.000Z"), note: "Ping Jane", contactId: "contact-1", doneAt: null, createdAt: at("2026-11-02T12:00:00.000Z") },
    ],
    attachments: [
      { kind: "CV", fileName: "cv.pdf", contentType: "application/pdf", sizeBytes: 1234, createdAt: at("2026-11-02T13:00:00.000Z") },
    ],
    ...overrides,
  };
}

const row: AccountExportRow = {
  email: "a@test.com",
  name: "A",
  createdAt: at("2026-10-01T00:00:00.000Z"),
  timeZone: "Europe/Berlin",
  staleDigestEnabled: true,
  staleDays: null,
  interviewRemindersEnabled: false,
  followUpRemindersEnabled: true,
  tags: [{ name: "Referral", color: "GREEN" }],
  applications: [application()],
};

describe("toAccountExport", () => {
  const now = at("2026-12-10T08:00:00.000Z");

  it("produces a file that matches the shared schema", () => {
    const result = toAccountExport(row, now);

    expect(AccountExportSchema.parse(result)).toEqual(result);
    expect(result).toMatchObject({ format: "job-tracker-export", version: 1, exportedAt: "2026-12-10T08:00:00.000Z" });
    expect(result.user).toEqual({
      email: "a@test.com",
      name: "A",
      createdAt: "2026-10-01T00:00:00.000Z",
      settings: {
        timeZone: "Europe/Berlin",
        staleDigestEnabled: true,
        staleDays: null,
        interviewRemindersEnabled: false,
        followUpRemindersEnabled: true,
      },
    });
  });

  it("writes amounts as decimal strings, follow-up days as dates and nested times as ISO", () => {
    const [app] = toAccountExport(row, now).applications;

    expect(app).toMatchObject({ salaryMin: "60000.00", salaryMax: null, archivedAt: null });
    expect(app!.followUps[0]).toEqual({
      dueDate: "2026-11-10",
      note: "Ping Jane",
      contactId: "contact-1",
      doneAt: null,
      createdAt: "2026-11-02T12:00:00.000Z",
    });
    expect(app!.interviews[0]!.scheduledAt).toBe("2026-11-05T13:00:00.000Z");
    expect(app!.attachments[0]).toEqual({
      kind: "CV",
      fileName: "cv.pdf",
      contentType: "application/pdf",
      sizeBytes: 1234,
      createdAt: "2026-11-02T13:00:00.000Z",
    });
  });

  it("lists the user's tags and each application's tag names", () => {
    const result = toAccountExport(row, now);

    expect(result.tags).toEqual([{ name: "Referral", color: "GREEN" }]);
    expect(result.applications[0]!.tags).toEqual(["Referral"]);
  });

  it("marks archived applications with their archive date", () => {
    const archived = application({ id: "app-2", deletedAt: at("2026-11-20T00:00:00.000Z") });
    const result = toAccountExport({ ...row, applications: [archived] }, now);

    expect(result.applications[0]!.archivedAt).toBe("2026-11-20T00:00:00.000Z");
  });

  it("drops a follow-up's link to a contact that isn't exported", () => {
    const app = application({ contacts: [] });
    const result = toAccountExport({ ...row, applications: [app] }, now);

    expect(result.applications[0]!.followUps[0]!.contactId).toBeNull();
  });
});
