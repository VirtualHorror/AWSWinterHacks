import { afterEach, expect, it, vi } from "vitest";
import { createBrowserRehearsalRun, type DrillRun } from "@kohraguard/core";
import * as api from "../src/lib/api-client";

const now = 1_800_000_000_000;
const sandbox: DrillRun = {
  ...createBrowserRehearsalRun(now, "test-operation"),
  runId: "s" + "a".repeat(22),
  environment: "AWS_SANDBOX",
  lastPolicyDecision: null,
  events: [],
};
const team: DrillRun = {
  ...sandbox,
  runId: "t" + "b".repeat(22),
  mode: "TEAM_PHONE",
  environment: "AWS_TEAM_DRILL",
  deliveryState: "PENDING",
};
const snapshot = (run: DrillRun) => Response.json({ run, serverNowMs: now });
const operatorOrigin = "http://127.0.0.1:4785";
const publicOrigin = "https://public.example";
const session = { nonce: "opaque-test-nonce", publicOrigin };

afterEach(() => vi.unstubAllGlobals());

it("only accepts the two exact loopback paths as operator views", () => {
  expect(api.boardRoute(new URL(publicOrigin + "/dispatch")).view).toBe("public");
  expect(api.boardRoute(new URL("http://127.0.0.1:5173/supervisor")).view).toBe("public");
  expect(api.boardRoute(new URL(operatorOrigin + "/dispatch")).view).toBe("dispatch");
  expect(api.boardRoute(new URL(operatorOrigin + "/supervisor")).view).toBe("supervisor");
  expect(api.boardRoute(new URL(operatorOrigin + "/dispatch#/receipt/x")).view).toBe("receipt");
});

it("requires historical data from the server before advertising AWS", async () => {
  vi.stubEnv("VITE_API_BASE_URL", "https://elsewhere.example");
  expect(api.getHistoricalPreview().environment).toBe("LOCAL_PREVIEW");
  vi.unstubAllEnvs();
  vi.stubGlobal("fetch", async () => new Response("<html>Vite index</html>"));
  await expect(api.fetchHistoricalCorridor()).rejects.toThrow();
  vi.stubGlobal("fetch", async () => Response.json({ environment: "AWS_SANDBOX", serverNowMs: now }));
  await expect(api.fetchHistoricalCorridor()).rejects.toThrow();
  vi.stubGlobal("fetch", async () =>
    Response.json({
      ...api.getHistoricalPreview(),
      environment: "AWS_SANDBOX",
      serverNowMs: now,
    }),
  );
  expect((await api.fetchHistoricalCorridor()).environment).toBe("AWS_SANDBOX");
});

it("confines one cryptographic session proof to same-origin sandbox writes and binds actions to version", async () => {
  const requests: Request[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    requests.push(new Request(new URL(url, publicOrigin), init));
    return snapshot(sandbox);
  });
  const client = api.createDrillClient({ view: "public" });
  await client.start();
  await client.status(sandbox.runId);
  await client.act(sandbox, "ACKNOWLEDGE");
  await client.tryClose(sandbox.runId);
  await api.createDrillClient({ view: "public" }).tryClose();
  expect(requests.map((r) => r.url)).toEqual(
    [
      "/v1/drills",
      "/v1/receipts/" + sandbox.runId,
      "/v1/drills/" + sandbox.runId + "/actions",
      "/v1/try-close",
      "/v1/try-close",
    ].map((path) => publicOrigin + path),
  );
  const [create, read, write, probe, other] = requests.map((r) => r.headers.get("x-kg-session"));
  expect(create).toMatch(/^[0-9a-f]{64}$/);
  expect([read, write, probe]).toEqual([null, create, create]);
  expect(other).not.toEqual(create);
  expect(await requests[0]!.json()).toEqual({
    scenarioId: "dec15-2025-0515",
    operationId: expect.stringMatching(/^[0-9a-f]{32}$/),
  });
  expect(await requests[2]!.json()).toEqual({ action: "ACKNOWLEDGE", expectedVersion: 1 });
  expect(await requests[3]!.json()).toEqual({ runId: sandbox.runId });
  expect(await requests[4]!.json()).toEqual({});
});

it("rejects mutations on a receipt including a team receipt", async () => {
  const fetch = vi.fn(async () => snapshot(team));
  vi.stubGlobal("fetch", fetch);
  const client = api.createDrillClient({ view: "receipt", receiptId: team.runId });
  expect((await client.status()).run).toEqual(team);
  await expect(client.start()).rejects.toThrow();
  await expect(client.tryClose()).rejects.toThrow();
  await expect(client.act(team, "ACKNOWLEDGE")).rejects.toThrow();
  await expect(client.brief(team.runId)).rejects.toThrow();
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("refuses malformed receipt paths without dropping into a writable view", async () => {
  const route = api.boardRoute(new URL(publicOrigin + "/#/receipt/../foo"));
  expect(route.view).toBe("receipt");
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  await expect(api.createDrillClient(route).status()).rejects.toThrow();
  expect(fetch).not.toHaveBeenCalled();
});

it("separates dispatch and supervisor writes, binds resolution to the packet, and sends no browser proof", async () => {
  const messages: unknown[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url === "/desk/session") return Response.json(session);
    const headers = new Headers(init.headers);
    messages.push([
      url,
      headers.get("x-kg-desk"),
      headers.get("x-kg-session"),
      JSON.parse(String(init.body)),
    ]);
    return snapshot(team);
  });
  const supervisor = api.createDrillClient({ view: "supervisor" });
  const dispatch = api.createDrillClient({ view: "dispatch" });
  await expect(dispatch.brief(team.runId)).rejects.toThrow();
  await expect(dispatch.act(team, "TAKE_REVIEW")).rejects.toThrow();
  await expect(supervisor.act(team, "ACKNOWLEDGE")).rejects.toThrow();
  await expect(supervisor.start()).rejects.toThrow();
  await dispatch.start();
  await supervisor.act(
    {
      ...team,
      version: 3,
      recheckPacket: {
        packetId: "pkt",
        runId: team.runId,
        boundVersion: 3,
        loadedAtUtc: new Date(now).toISOString(),
        expiresAtUtc: new Date(now + 60000).toISOString(),
        firstSliceLabel: "11:30",
        secondSliceLabel: "12:30",
        minVisibilityM: 1200,
        holdPresent: false,
        coverageComplete: true,
        localConfirmationChecked: false,
      },
    },
    "RESOLVE",
    true,
  );
  expect(messages).toEqual([
    ["/desk", session.nonce, null, { command: "start", operationId: expect.any(String) }],
    [
      "/desk",
      session.nonce,
      null,
      {
        command: "act",
        runId: team.runId,
        action: "RESOLVE",
        expectedVersion: 3,
        localConfirmationChecked: true,
        recheckPacketId: "pkt",
      },
    ],
  ]);
});

it("preserves operation ID after an ambiguous start, never automatically resends", async () => {
  const attempts: string[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    attempts.push(JSON.parse(String(init.body)).operationId);
    if (attempts.length === 1) throw new Error("lost response");
    return snapshot(sandbox);
  });
  const client = api.createDrillClient({ view: "public" });
  await expect(client.start()).rejects.toThrow();
  expect(attempts).toHaveLength(1);
  await client.start();
  expect(attempts[1]).toBe(attempts[0]);
  await client.start();
  expect(attempts[2]).not.toBe(attempts[1]);
});

it("forwards an explicit AVP outage unchanged and rejects mismatched run IDs", async () => {
  const decision = {
    action: "ResolveDrill",
    verdict: "UNAVAILABLE",
    determiningPolicyIds: [],
    determiningAliases: [],
    plainReason: "Authorization unavailable",
    evaluationErrors: [],
    source: "AVP",
    evaluatedAtUtc: new Date(now).toISOString(),
    latencyMs: 300,
  };
  vi.stubGlobal("fetch", async () =>
    Response.json(
      {
        code: "AUTH_DOWN",
        message: "Authorization unavailable",
        retrySafe: true,
        decision,
      },
      { status: 503 },
    ),
  );
  const client = api.createDrillClient({ view: "public" });
  await expect(client.tryClose()).rejects.toMatchObject({ decision });
  vi.stubGlobal("fetch", async () => snapshot(sandbox));
  await expect(client.status("s" + "x".repeat(22))).rejects.toThrow();
});

it("rejects a clock or version rollback without discarding newer versions", () => {
  const current = { run: { ...sandbox, version: 3 }, serverNowMs: now };
  expect(api.isNewerSnapshot(current, { run: sandbox, serverNowMs: now + 500 })).toBe(false);
  expect(api.isNewerSnapshot(current, { ...current, serverNowMs: now - 1 })).toBe(false);
  expect(api.isNewerSnapshot(current, { run: { ...sandbox, version: 4 }, serverNowMs: now })).toBe(true);
});

it("surfaces an explicit operator stall and armed state with no private history data", async () => {
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url === "/desk/session") return Response.json(session);
    if (JSON.parse(String(init.body)).command === "history") {
      return Response.json({
        history: [
          {
            type: "TaskStateEntered",
            state: "Notify",
            timestampUtc: "2025-12-15T00:00:00.000Z",
            input: "ignored",
          },
        ],
      });
    }
    return Response.json({ run: team, serverNowMs: now, armed: false, stalled: true });
  });
  const client = api.createDrillClient({ view: "supervisor" });
  expect(await client.status()).toMatchObject({ armed: false, stalled: true });
  expect(await client.history(team.runId)).toEqual([
    { type: "TaskStateEntered", state: "Notify", timestampUtc: "2025-12-15T00:00:00.000Z" },
  ]);
});

it("never treats server replay data as a live batch", async () => {
  vi.stubGlobal("fetch", async () =>
    Response.json({
      ...api.getHistoricalPreview(),
      environment: "AWS_SANDBOX",
      serverNowMs: now,
    }),
  );
  await expect(api.fetchLiveCorridor(true)).rejects.toThrow("Inconsistent");
});

it("allows early ResolveDrill without a recheck packet and surfaces the live AVP DENY decision", async () => {
  const denyDecision = {
    action: "ResolveDrill" as const,
    verdict: "DENY" as const,
    determiningPolicyIds: [],
    determiningAliases: [
      "forbid-resolve-hold-still-present",
      "forbid-resolve-missing-or-stale-recheck",
      "forbid-resolve-missing-local-confirmation",
    ],
    plainReason: "The latest check still shows a hold near Mathura.",
    evaluationErrors: [],
    source: "AVP" as const,
    evaluatedAtUtc: new Date(now).toISOString(),
    latencyMs: 39,
  };
  const payloads: unknown[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (url === "/desk/session") return Response.json(session);
    payloads.push(JSON.parse(String(init?.body)));
    return Response.json(
      {
        code: "DENY",
        message: denyDecision.plainReason,
        retrySafe: false,
        decision: denyDecision,
      },
      { status: 403 },
    );
  });
  const supervisor = api.createDrillClient({ view: "supervisor" });
  const claimedWithoutPacket: DrillRun = {
    ...team,
    version: 4,
    ownerState: "SUPERVISOR_CLAIMED",
    recheckPacket: null,
  };
  await expect(supervisor.act(claimedWithoutPacket, "RESOLVE", false)).rejects.toMatchObject({
    status: 403,
    decision: denyDecision,
  });
  expect(payloads).toEqual([
    {
      command: "act",
      runId: team.runId,
      action: "RESOLVE",
      expectedVersion: 4,
      localConfirmationChecked: false,
    },
  ]);
});
