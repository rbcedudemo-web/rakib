import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));

describe("100ms app token", () => {
  it("is an HS256 JWT with the claims 100ms asks for", async () => {
    process.env.HMS_APP_ACCESS_KEY = "key123";
    process.env.HMS_APP_SECRET = "secret456";
    const { appToken, hmsConfigured } = await import("./hms");
    expect(hmsConfigured()).toBe(true);
    const token = appToken("room1", "user1", "student", 3600);
    const [h, p, sig] = token.split(".");
    expect(JSON.parse(Buffer.from(h, "base64url").toString())).toEqual({ alg: "HS256", typ: "JWT" });
    const claims = JSON.parse(Buffer.from(p, "base64url").toString());
    expect(claims).toMatchObject({ access_key: "key123", room_id: "room1", user_id: "user1", role: "student", type: "app", version: 2 });
    expect(claims.exp - claims.iat).toBe(3600);
    expect(typeof claims.jti).toBe("string");
    expect(sig).toBe(createHmac("sha256", "secret456").update(`${h}.${p}`).digest("base64url"));
  });

  it("keeps the token life between 10 minutes and 24 hours", async () => {
    const { appToken } = await import("./hms");
    const life = (s: number) => {
      const c = JSON.parse(Buffer.from(appToken("r", "u", "teacher", s).split(".")[1], "base64url").toString());
      return c.exp - c.iat;
    };
    expect(life(-50)).toBe(600);
    expect(life(999999)).toBe(86400);
  });
});
