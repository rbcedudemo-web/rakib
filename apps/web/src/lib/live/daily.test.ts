import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const update = vi.fn(() => ({ eq: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: () => ({ update }) }) }));

const calls: { url: string; init: RequestInit }[] = [];
function fakeFetch(responses: { status: number; body: unknown }[]) {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const r = responses.shift()!;
    return new Response(JSON.stringify(r.body), { status: r.status });
  }));
}
afterEach(() => { calls.length = 0; vi.unstubAllGlobals(); });

describe("Daily live rooms", () => {
  it("names one room per class with allowed characters", async () => {
    const { roomNameFor } = await import("./daily");
    expect(roomNameFor("20000000-0000-0000-0000-000000000001")).toBe("live-20000000000000000000000000000001");
  });

  it("makes a private room when it does not exist yet", async () => {
    process.env.DAILY_API_KEY = "k1";
    fakeFetch([{ status: 404, body: { error: "not-found" } }, { status: 200, body: { name: "live-x", url: "https://d.daily.co/live-x" } }]);
    const { ensureRoom } = await import("./daily");
    const room = await ensureRoom("x", Date.now() + 3600_000);
    expect(room.url).toBe("https://d.daily.co/live-x");
    expect(calls[1].url).toBe("https://api.daily.co/v1/rooms");
    expect((calls[1].init.headers as Record<string, string>).Authorization).toBe("Bearer k1");
    const body = JSON.parse(String(calls[1].init.body));
    expect(body).toMatchObject({ privacy: "private", properties: { eject_at_room_exp: true } });
  });

  it("gives students no sending rights and the teacher owner rights", async () => {
    fakeFetch([{ status: 200, body: { token: "s" } }, { status: 200, body: { token: "t" } }]);
    const { meetingToken } = await import("./daily");
    expect(await meetingToken({ room: "r", userId: "u", userName: "মিম", teacher: false, expSeconds: 3600 })).toBe("s");
    await meetingToken({ room: "r", userId: "t1", userName: "স্যার", teacher: true, expSeconds: 3600 });
    const student = JSON.parse(String(calls[0].init.body)).properties;
    const teacher = JSON.parse(String(calls[1].init.body)).properties;
    expect(student).toMatchObject({ room_name: "r", is_owner: false, permissions: { canSend: false, canAdmin: false } });
    expect(teacher).toMatchObject({ is_owner: true, permissions: { canSend: true, canAdmin: ["participants"] } });
  });
});
