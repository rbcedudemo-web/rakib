import { describe, expect, it, vi } from "vitest";
import { TokenVerifier } from "livekit-server-sdk";

vi.mock("server-only", () => ({}));
process.env.LIVEKIT_URL = "wss://demo.livekit.cloud";
process.env.LIVEKIT_API_KEY = "APItestkey";
process.env.LIVEKIT_API_SECRET = "a-test-secret-that-is-long-enough-123456";

const verify = (jwt: string) => new TokenVerifier("APItestkey", "a-test-secret-that-is-long-enough-123456").verify(jwt);

describe("LiveKit live rooms", () => {
  it("names one room per class and marks teacher and student identities", async () => {
    const { roomNameFor, identityFor, liveConfigured } = await import("./livekit");
    expect(roomNameFor("20000000-0000-0000-0000-000000000001")).toBe("live-20000000000000000000000000000001");
    expect(identityFor("u1", true)).toBe("t-u1");
    expect(identityFor("u1", false)).toBe("s-u1");
    expect(liveConfigured()).toBe(true);
  });

  it("lets a student only watch, chat and raise a hand", async () => {
    const { accessToken } = await import("./livekit");
    const claims = await verify(await accessToken({ room: "live-x", userId: "u1", userName: "মিম", teacher: false, ttlSeconds: 3600 }));
    expect(claims.sub).toBe("s-u1");
    expect(claims.name).toBe("মিম");
    expect(claims.video).toMatchObject({ room: "live-x", roomJoin: true, canPublish: false, canSubscribe: true, canPublishData: true, canUpdateOwnMetadata: true });
    expect(claims.video?.roomAdmin).toBeFalsy();
  });

  it("lets the teacher send video and manage the room", async () => {
    const { accessToken } = await import("./livekit");
    const claims = await verify(await accessToken({ room: "live-x", userId: "t1", userName: "স্যার", teacher: true, ttlSeconds: 3600 }));
    expect(claims.sub).toBe("t-t1");
    expect(claims.video).toMatchObject({ room: "live-x", roomJoin: true, roomAdmin: true, canPublish: true });
  });

  it("gives a student only the microphone", async () => {
    const { studentPermission } = await import("./livekit");
    const { TrackSource } = await import("livekit-server-sdk");
    expect(studentPermission(true)).toMatchObject({ canPublish: true, canPublishSources: [TrackSource.MICROPHONE], canSubscribe: true });
    expect(studentPermission(false)).toMatchObject({ canPublish: false, canPublishSources: [] });
  });
});
