import { describe, expect, it } from "vitest";
import {
  computeDrillClock,
  computeLiveValidity,
  formatIstDate,
  formatIstTime,
  reviseNoticeEdition,
} from "../src/index.js";

describe("Authoritative server clock, 10x drill mapping, and >= expiry boundary", () => {
  const startEpochSec = 1_766_200_000;
  const startMs = startEpochSec * 1000;

  it("rejects reads/writes before issue/start", () => {
    const clock = computeDrillClock(startEpochSec, startMs - 1000);
    expect(clock.noticeState).toBe("PREVIEW");
    expect(clock.canAcceptDriverAck).toBe(false);
    expect(clock.isExpired).toBe(false);
    expect(clock.beforeStart).toBe(true);
  });

  it("maps 10 scenario seconds per real second using integer seconds and exact T+35s ACK cutoff", () => {
    // At T + 34.999s -> elapsedRealSec = 34, ACK allowed
    const beforeAckEnd = computeDrillClock(startEpochSec, startMs + 34_999);
    expect(beforeAckEnd.elapsedRealSec).toBe(34);
    expect(beforeAckEnd.scenarioTimeIstLabel).toBe("05:20:40 IST");
    expect(beforeAckEnd.canAcceptDriverAck).toBe(true);
    expect(beforeAckEnd.escalationDue).toBe(false);
    expect(beforeAckEnd.noticeState).toBe("ACTIVE");

    // At exact T + 35.000s -> exclusive boundary! Driver ACK rejected, escalation due
    const atAckEnd = computeDrillClock(startEpochSec, startMs + 35_000);
    expect(atAckEnd.elapsedRealSec).toBe(35);
    expect(atAckEnd.canAcceptDriverAck).toBe(false);
    expect(atAckEnd.escalationDue).toBe(true);
    expect(atAckEnd.noticeState).toBe("ACTIVE");
  });

  it("enforces exact >= expiry at T+90s (cutoff - 1s, exact cutoff, +1s)", () => {
    // cutoff - 1s (T + 89s -> 05:29:50 IST)
    const beforeExpiry = computeDrillClock(startEpochSec, startMs + 89_000);
    expect(beforeExpiry.isExpired).toBe(false);
    expect(beforeExpiry.noticeState).toBe("ACTIVE");
    expect(beforeExpiry.remainingRealSec).toBe(1);

    // exact cutoff (T + 90s -> 05:30:00 IST) => EXPIRED (>=)
    const exactExpiry = computeDrillClock(startEpochSec, startMs + 90_000);
    expect(exactExpiry.isExpired).toBe(true);
    expect(exactExpiry.noticeState).toBe("EXPIRED");
    expect(exactExpiry.scenarioTimeIstLabel).toBe("05:30:00 IST");
    expect(exactExpiry.remainingRealSec).toBe(0);

    // cutoff + 1s (T + 91s) => EXPIRED
    const afterExpiry = computeDrillClock(startEpochSec, startMs + 91_000);
    expect(afterExpiry.isExpired).toBe(true);
    expect(afterExpiry.noticeState).toBe("EXPIRED");
  });

  it("preserves original noticeEndMs on text/language revision and rejects superseded editions", () => {
    const rev1 = {
      edition: 1,
      serverStartEpochSec: startEpochSec,
      noticeEndEpochSec: startEpochSec + 90,
      superseded: false,
    };
    const rev2 = reviseNoticeEdition(rev1);
    expect(rev2.edition).toBe(2);
    expect(rev2.noticeEndEpochSec).toBe(rev1.noticeEndEpochSec);

    const supersededClock = computeDrillClock(startEpochSec, startMs + 10_000, {
      superseded: true,
    });
    expect(supersededClock.noticeState).toBe("SUPERSEDED");
    expect(supersededClock.canAcceptDriverAck).toBe(false);
  });

  it("clips live assessment validity to earliest of fetch+10m, sample+30m, eval+15m, and next rule-band boundary", () => {
    // 08:55 IST = 03:25 UTC -> next rule-band boundary is 09:00 IST (03:30 UTC), only 5 min away!
    const evalMs = Date.parse("2026-12-20T03:25:00Z");
    const validUntil = computeLiveValidity(
      evalMs - 60_000, // fetched 1m ago -> +10m = 03:34
      evalMs - 300_000, // sample 5m ago -> +30m = 03:50
      evalMs, // eval + 15m = 03:40
    );
    expect(validUntil.validUntilUtcIso).toBe("2026-12-20T03:30:00.000Z");
    expect(validUntil.clippedToRuleBand).toBe(true);
    expect(formatIstTime(Date.parse(validUntil.validUntilUtcIso))).toBe("09:00 IST");
    expect(formatIstDate(Date.parse("2025-12-14T23:00:00Z"))).toBe("15 Dec 2025");
  });
});
