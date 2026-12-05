import { describe, it, expect } from "vitest";
import { chainedStayDefaults, chainedTransportDefaults } from "../itemChaining";

// Stand-in for useTimezoneResolver: the first zone given, else UTC.
const resolveTz = (...candidates: Array<string | null | undefined>) =>
  candidates.find(Boolean) ?? "UTC";

describe("chainedTransportDefaults", () => {
  const lisbonToPorto = {
    toLocationId: 7,
    toLocationName: "Porto",
    arrivalTime: "2026-10-05T16:00:00.000Z",
    endTimezone: "Europe/Lisbon",
  };

  it("takes the from-place, zone and a departure after the layover from the last arrival", () => {
    expect(chainedTransportDefaults([lisbonToPorto], resolveTz, "UTC")).toEqual({
      fromLocationId: 7,
      fromLocationName: "Porto",
      startTimezone: "Europe/Lisbon",
      // 16:00Z is 17:00 in Lisbon (WEST); two hours later is 19:00, then an hour for the arrival.
      departureLocal: "2026-10-05T19:00",
      arrivalLocal: "2026-10-05T20:00",
    });
  });

  it("follows the leg that arrives last, whatever order the list is in", () => {
    const earlier = { ...lisbonToPorto, toLocationId: 1, arrivalTime: "2026-10-03T10:00:00.000Z" };
    const result = chainedTransportDefaults([lisbonToPorto, earlier], resolveTz, "UTC");
    expect(result?.fromLocationId).toBe(7);
  });

  it("ignores legs with no arrival and returns null when none is left", () => {
    expect(chainedTransportDefaults([{ toLocationId: 3, arrivalTime: null }], resolveTz, "UTC")).toBeNull();
    expect(chainedTransportDefaults([], resolveTz, "UTC")).toBeNull();
  });

  it("falls back to the trip zone and empty names when the leg has none", () => {
    const result = chainedTransportDefaults(
      [{ arrivalTime: "2026-10-05T10:00:00.000Z" }],
      resolveTz,
      "Asia/Tokyo"
    );
    expect(result).toMatchObject({
      fromLocationId: null,
      fromLocationName: "",
      startTimezone: null,
      departureLocal: "2026-10-05T21:00",
    });
  });

  it("only follows legs that arrive on or before the given day", () => {
    const day2 = { toLocationId: 2, arrivalTime: "2026-10-02T10:00:00.000Z" };
    const day6 = { toLocationId: 6, arrivalTime: "2026-10-06T10:00:00.000Z" };
    const result = chainedTransportDefaults([day2, day6], resolveTz, "UTC", {
      onOrBeforeDay: "2026-10-03",
    });
    expect(result?.fromLocationId).toBe(2);
    expect(
      chainedTransportDefaults([day6], resolveTz, "UTC", { onOrBeforeDay: "2026-10-03" })
    ).toBeNull();
  });

  it("reads the arrival day in the arrival zone when filtering by day", () => {
    // 23:30Z on the 2nd is already the 3rd in Tokyo.
    const leg = { toLocationId: 4, arrivalTime: "2026-10-02T23:30:00.000Z", endTimezone: "Asia/Tokyo" };
    expect(
      chainedTransportDefaults([leg], resolveTz, "UTC", { onOrBeforeDay: "2026-10-02" })
    ).toBeNull();
    expect(
      chainedTransportDefaults([leg], resolveTz, "UTC", { onOrBeforeDay: "2026-10-03" })
    ).not.toBeNull();
  });
});

describe("chainedStayDefaults", () => {
  const first = { checkOutDate: "2026-10-05T09:00:00.000Z", timezone: "Europe/Lisbon" };

  it("checks in at the last check-out and out the next day at 11:00, in the same zone", () => {
    expect(chainedStayDefaults([first], resolveTz, "UTC")).toEqual({
      checkInLocal: "2026-10-05T10:00",
      checkOutLocal: "2026-10-06T11:00",
      timezone: "Europe/Lisbon",
    });
  });

  it("follows the latest check-out", () => {
    const later = { checkOutDate: "2026-10-09T10:00:00.000Z", timezone: null };
    const result = chainedStayDefaults([later, first], resolveTz, "UTC");
    expect(result).toEqual({
      checkInLocal: "2026-10-09T10:00",
      checkOutLocal: "2026-10-10T11:00",
      timezone: null,
    });
  });

  it("rolls the check-out over a month end", () => {
    const result = chainedStayDefaults(
      [{ checkOutDate: "2026-10-31T10:00:00.000Z", timezone: null }],
      resolveTz,
      "UTC"
    );
    expect(result?.checkOutLocal).toBe("2026-11-01T11:00");
  });

  it("returns null with no earlier check-out", () => {
    expect(chainedStayDefaults([], resolveTz, "UTC")).toBeNull();
    expect(chainedStayDefaults([{ checkOutDate: null }], resolveTz, "UTC")).toBeNull();
  });

  it("only follows stays that check out on or before the given day", () => {
    const result = chainedStayDefaults([first], resolveTz, "UTC", { onOrBeforeDay: "2026-10-04" });
    expect(result).toBeNull();
    expect(chainedStayDefaults([first], resolveTz, "UTC", { onOrBeforeDay: "2026-10-05" })).not.toBeNull();
  });
});
