import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiRequestError, getLeaderboard } from "../src/lib/api";

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubFetch(result: () => Promise<Response>) {
  vi.stubGlobal("fetch", vi.fn(result));
}

describe("API client errors", () => {
  it("keeps the server's own error message", async () => {
    stubFetch(async () =>
      new Response(JSON.stringify({ error: "Period must be today or month." }), {
        status: 400,
      }),
    );

    await expect(getLeaderboard("today")).rejects.toMatchObject({
      status: 400,
      message: "Period must be today or month.",
    });
  });

  it("explains an HTML error page instead of failing to parse it", async () => {
    stubFetch(async () =>
      new Response("<!doctype html><title>502 Bad Gateway</title>", {
        status: 502,
      }),
    );

    const error = await getLeaderboard("today").catch((caught) => caught);
    expect(error).toBeInstanceOf(ApiRequestError);
    expect(error).toMatchObject({
      status: 502,
      message: "Study is having trouble right now. Try again in a moment.",
    });
  });

  it("reports a network failure as unreachable", async () => {
    stubFetch(async () => {
      throw new TypeError("Failed to fetch");
    });

    await expect(getLeaderboard("today")).rejects.toMatchObject({
      status: 0,
      message: "Could not reach Study. Check your connection and try again.",
    });
  });
});
