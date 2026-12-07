import { describe, expect, it } from "vitest";
import { calendarFeedUrls } from "./calendar";

describe("calendarFeedUrls", () => {
  it("points at the API's feed route, with a webcal twin", () => {
    const token = "abc_DEF-123".padEnd(43, "x");

    expect(calendarFeedUrls(token)).toEqual({
      https: `http://localhost:3001/calendar-feed/${token}.ics`,
      webcal: `webcal://localhost:3001/calendar-feed/${token}.ics`,
    });
  });
});
