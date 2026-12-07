import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/App";
import type {
  DashboardResponse,
  LeaderboardResponse,
} from "../shared/contracts";

const profile = {
  id: "123e4567-e89b-42d3-a456-426614174000",
  displayName: "Batu",
};

const dashboard: DashboardResponse = {
  user: profile,
  serverTime: "2026-06-06T10:00:00.000Z",
  state: "resting",
  activeSince: null,
  carriedSeconds: 0,
  currentDay: {
    date: "2026-06-06",
    totalSeconds: 13_320,
    sessionCount: 2,
  },
  month: "2026-06",
  days: [
    {
      date: "2026-06-06",
      totalSeconds: 13_320,
      sessionCount: 2,
    },
  ],
  sessions: [],
  adjustments: [],
  notes: [],
  streak: {
    days: 4,
    todayDone: true,
    best: 6,
    week: [
      { date: "2026-05-31", done: false },
      { date: "2026-06-01", done: false },
      { date: "2026-06-02", done: false },
      { date: "2026-06-03", done: true },
      { date: "2026-06-04", done: true },
      { date: "2026-06-05", done: true },
      { date: "2026-06-06", done: true },
    ],
  },
};

const todayLeaderboard: LeaderboardResponse = {
  serverTime: "2026-06-06T10:00:00.000Z",
  period: "today",
  periodStart: "2026-06-06T03:00:00.000Z",
  periodEnd: "2026-06-06T10:00:00.000Z",
  entries: [
    {
      rank: 1,
      user: { id: "ada", displayName: "Ada" },
      totalSeconds: 14_400,
      isStudying: true,
      streak: { days: 12, todayDone: true },
    },
    {
      rank: 2,
      user: profile,
      totalSeconds: 13_320,
      isStudying: false,
      streak: { days: 4, todayDone: true },
    },
  ],
  currentUser: {
    rank: 2,
    user: profile,
    totalSeconds: 13_320,
    isStudying: false,
    streak: { days: 4, todayDone: true },
  },
};

const monthLeaderboard: LeaderboardResponse = {
  ...todayLeaderboard,
  period: "month",
  periodStart: "2026-06-01T03:00:00.000Z",
  entries: [
    {
      rank: 1,
      user: { id: "cara", displayName: "Cara" },
      totalSeconds: 72_000,
      isStudying: false,
      streak: { days: 0, todayDone: false },
    },
  ],
  currentUser: null,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

type FetchHandler = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

function stubApi(
  handler: FetchHandler,
  user: typeof profile | null = profile,
  isAdmin = false,
) {
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
    String(input) === "/api/auth/session"
      ? Promise.resolve(
          jsonResponse({ user, isAdmin, googleClientId: "client-id" }),
        )
      : handler(input, init),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function stubGoogleIdentity() {
  let callback: ((response: { credential?: string }) => void) | null = null;
  vi.stubGlobal("google", {
    accounts: {
      id: {
        initialize: vi.fn((config: { callback: typeof callback }) => {
          callback = config.callback;
        }),
        renderButton: vi.fn(),
        disableAutoSelect: vi.fn(),
      },
    },
  });
  return {
    signIn: (credential: string) => callback?.({ credential }),
  };
}

beforeEach(() => {
  vi.spyOn(Date, "now").mockReturnValue(Date.parse(dashboard.serverTime));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("App", () => {
  it("signs in with Google and names a new profile", async () => {
    const google = stubGoogleIdentity();
    const fetchMock = stubApi(async (input, init) => {
      const url = String(input);
      if (url === "/api/auth/google") {
        const body = JSON.parse(String(init?.body));
        return jsonResponse(
          body.profile
            ? { status: "signed_in", user: profile, isAdmin: false }
            : { status: "needs_profile", suggestedName: "Batu Han" },
        );
      }
      if (url.startsWith("/api/leaderboard")) {
        return jsonResponse(todayLeaderboard);
      }
      return jsonResponse(dashboard);
    }, null);
    const user = userEvent.setup();

    render(<App />);
    expect(
      await screen.findByText(/only you can change your study history/i),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(window.google?.accounts?.id?.renderButton).toHaveBeenCalled(),
    );

    act(() => google.signIn("google-token"));
    const nameField = await screen.findByLabelText("Your name");
    expect(nameField).toHaveValue("Batu Han");
    expect(
      screen.queryByRole("button", { name: /link my old profile/i }),
    ).not.toBeInTheDocument();

    await user.clear(nameField);
    await user.type(nameField, "Batu");
    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByText("Studying as")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/google",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          credential: "google-token",
          profile: { name: "Batu" },
        }),
      }),
    );
  });

  it("restores a signed-in session and signs out", async () => {
    const fetchMock = stubApi(async (input) => {
      const url = String(input);
      if (url === "/api/auth/logout") return jsonResponse({ ok: true });
      if (url.startsWith("/api/leaderboard")) {
        return jsonResponse(todayLeaderboard);
      }
      return jsonResponse(dashboard);
    });
    const user = userEvent.setup();

    render(<App />);
    expect(await screen.findByText("Batu")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Sign out" }));
    expect(
      await screen.findByText(/only you can change your study history/i),
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/logout",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("shows the daily streak and opens its details", async () => {
    stubApi(async (input) => {
      const url = String(input);
      if (url.startsWith("/api/leaderboard")) {
        return jsonResponse(todayLeaderboard);
      }
      return jsonResponse({
        ...dashboard,
        currentDay: { ...dashboard.currentDay, totalSeconds: 12 * 60 },
        streak: {
          ...dashboard.streak,
          days: 3,
          todayDone: false,
          week: dashboard.streak.week.map((day, index) => ({
            ...day,
            done: index >= 3 && index < 6,
          })),
        },
      });
    });
    const user = userEvent.setup();

    render(<App />);
    await user.click(
      await screen.findByRole("button", {
        name: "3-day streak, study today to keep it",
      }),
    );

    const sheet = screen.getByRole("dialog", { name: "3-day streak" });
    expect(sheet).toHaveTextContent(
      "Study 18 more minutes today to keep your streak.",
    );
    expect(sheet).toHaveTextContent("12 of 30 min");
    expect(sheet).toHaveTextContent("Best streak 6 days");

    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows each person's streak on the leaderboard", async () => {
    stubApi(async (input) => {
      const url = String(input);
      if (url.startsWith("/api/leaderboard")) {
        return jsonResponse(todayLeaderboard);
      }
      return jsonResponse(dashboard);
    });

    render(<App />);
    const leaderboard = await screen.findByRole("region", {
      name: "Leaderboard",
    });

    expect(await within(leaderboard).findByText("12-day streak")).toBeInTheDocument();
    expect(within(leaderboard).getByText("4-day streak")).toBeInTheDocument();
  });

  it("returns to sign-in when the session has expired", async () => {
    stubApi(async () => jsonResponse({ error: "Sign in to continue." }, 401));

    render(<App />);

    expect(
      await screen.findByText(/only you can change your study history/i),
    ).toBeInTheDocument();
  });

  it("keeps the dashboard visible when a refresh fails", async () => {
    let dashboardRequests = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).startsWith("/api/leaderboard")) {
        return jsonResponse(todayLeaderboard);
      }
      dashboardRequests += 1;
      return dashboardRequests === 1
        ? jsonResponse(dashboard)
        : jsonResponse({ error: "Network unavailable" }, 503);
    });
    stubApi(fetchMock);

    render(<App />);
    expect(await screen.findAllByText("3h 42m")).toHaveLength(4);

    window.dispatchEvent(new Event("focus"));
    expect(await screen.findByText("Network unavailable")).toBeInTheDocument();
    expect(screen.getAllByText("3h 42m")).toHaveLength(4);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
  });

  it("switches between today and monthly leaderboard rankings", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/leaderboard") && url.includes("period=month")) {
        return jsonResponse(monthLeaderboard);
      }
      if (url.startsWith("/api/leaderboard")) {
        return jsonResponse(todayLeaderboard);
      }
      return jsonResponse(dashboard);
    });
    stubApi(fetchMock);
    const user = userEvent.setup();

    render(<App />);
    expect(await screen.findByText("Ada")).toBeInTheDocument();
    expect(screen.getByText("Studying now")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "This month" }));
    expect(await screen.findByText("Cara")).toBeInTheDocument();
    expect(
      screen.getByText("Study during this period to join the ranking."),
    ).toBeInTheDocument();
  });

  it("stops your history calendar at June 2026", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("/api/leaderboard")) {
        return jsonResponse(todayLeaderboard);
      }
      const month = new URL(url, "https://study.test").searchParams.get("month");
      return jsonResponse({ ...dashboard, month });
    });
    stubApi(fetchMock);
    const user = userEvent.setup();
    render(<App />);
    await screen.findByText("June 2026");

    const previous = screen.getByRole("button", { name: "Previous month" });
    expect(previous).toBeDisabled();
    await user.click(previous);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await user.click(screen.getByRole("button", { name: "Next month" }));
    expect(screen.getByText("July 2026")).toBeInTheDocument();
    expect(previous).toBeEnabled();
    await user.click(previous);
    expect(screen.getByText("June 2026")).toBeInTheDocument();
    expect(previous).toBeDisabled();
    expect(fetchMock.mock.calls
      .map(([url]) => String(url))
      .filter((url) => url.startsWith("/api/dashboard")))
      .toEqual([
        "/api/dashboard?month=2026-06",
        "/api/dashboard?month=2026-07",
        "/api/dashboard?month=2026-06",
      ]);
  });

  it("caps an active session and today's total at three hours", async () => {
    const cappedDashboard: DashboardResponse = {
      ...dashboard,
      state: "studying",
      activeSince: "2026-06-06T06:00:00.000Z",
      currentDay: { ...dashboard.currentDay, totalSeconds: 10_800 },
      days: [{ ...dashboard.days[0], totalSeconds: 10_800 }],
    };
    stubApi(
      vi.fn((input: RequestInfo | URL) =>
        Promise.resolve(
          String(input).startsWith("/api/leaderboard")
            ? jsonResponse(todayLeaderboard)
            : jsonResponse(cappedDashboard),
        ),
      ),
    );

    render(<App />);

    expect(await screen.findByText("03:00:00")).toBeInTheDocument();
    expect(
      screen.getByText("3-hour limit reached · Stop to log your time"),
    ).toBeInTheDocument();
    expect(screen.getByText("Stopped counting")).toBeInTheDocument();
    expect(
      screen.getByText("06:00 to 05:59, Istanbul time").parentElement,
    ).toHaveTextContent("3h");
  });

  it("asks how long a forgotten timer was studied before stopping it", async () => {
    let serverState: DashboardResponse = {
      ...dashboard,
      state: "studying",
      // 09:00 Istanbul; four hours ago, so the stretch passed its cap.
      activeSince: "2026-06-06T06:00:00.000Z",
    };
    const stateBodies: unknown[] = [];
    stubApi(async (input, init) => {
      const url = String(input);
      if (url.startsWith("/api/leaderboard")) {
        return jsonResponse(todayLeaderboard);
      }
      if (url === "/api/state") {
        stateBodies.push(JSON.parse(String(init?.body)));
        serverState = { ...serverState, state: "resting", activeSince: null };
        return jsonResponse({
          state: "resting",
          serverTime: serverState.serverTime,
          activeSince: null,
          carriedSeconds: 0,
        });
      }
      return jsonResponse(serverState);
    });
    const user = userEvent.setup();

    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Stop" }));

    const dialog = await screen.findByRole("dialog", {
      name: "How long did you study?",
    });
    expect(dialog).toHaveTextContent("running since 09:00 on Saturday, June 6");
    expect(dialog).toHaveTextContent("stopped counting at 12:00");
    expect(stateBodies).toEqual([]);

    await user.type(within(dialog).getByLabelText("Minutes studied"), "90");
    expect(dialog).toHaveTextContent("Counts toward Saturday, June 6, 2026.");
    await user.click(within(dialog).getByRole("button", { name: "Save and stop" }));

    expect(
      await screen.findByRole("button", { name: "Start studying" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(stateBodies).toEqual([{ state: "resting", studiedMinutes: 90 }]);
  });

  it("keeps a forgotten timer running when the question is cancelled", async () => {
    const stateRequests: string[] = [];
    stubApi(async (input) => {
      const url = String(input);
      if (url === "/api/state") stateRequests.push(url);
      if (url.startsWith("/api/leaderboard")) {
        return jsonResponse(todayLeaderboard);
      }
      return jsonResponse({
        ...dashboard,
        state: "studying",
        activeSince: "2026-06-06T06:00:00.000Z",
      });
    });
    const user = userEvent.setup();

    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Pause" }));
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByRole("button", { name: "Save and pause" }),
    ).toBeDisabled();
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("Stopped counting")).toBeInTheDocument();
    expect(stateRequests).toEqual([]);
  });

  it("pauses, resumes and stops the current session", async () => {
    let serverState: DashboardResponse = {
      ...dashboard,
      state: "studying",
      activeSince: "2026-06-06T09:30:00.000Z",
      carriedSeconds: 600,
    };
    const stateRequests: string[] = [];
    stubApi(async (input, init) => {
      const url = String(input);
      if (url.startsWith("/api/leaderboard")) {
        return jsonResponse(todayLeaderboard);
      }
      if (url === "/api/state") {
        const { state } = JSON.parse(String(init?.body));
        stateRequests.push(state);
        serverState =
          state === "paused"
            ? { ...serverState, state, activeSince: null, carriedSeconds: 2400 }
            : state === "studying"
              ? {
                  ...serverState,
                  state,
                  activeSince: serverState.serverTime,
                  carriedSeconds: 2400,
                }
              : { ...serverState, state, activeSince: null, carriedSeconds: 0 };
        return jsonResponse({
          state: serverState.state,
          serverTime: serverState.serverTime,
          activeSince: serverState.activeSince,
          carriedSeconds: serverState.carriedSeconds,
        });
      }
      return jsonResponse(serverState);
    });
    const user = userEvent.setup();

    render(<App />);

    // 10 minutes carried from before a pause plus 30 minutes in this stretch.
    expect(await screen.findByText("00:40:00")).toBeInTheDocument();
    const controls = screen.getByRole("group", { name: "Session controls" });
    expect(within(controls).getAllByRole("button").map((b) => b.textContent))
      .toEqual(["Pause", "Stop"]);

    await user.click(screen.getByRole("button", { name: "Pause" }));
    expect(await screen.findByText("Session paused")).toBeInTheDocument();
    expect(screen.getByText("Paused")).toBeInTheDocument();
    expect(screen.getByText("00:40:00")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Resume" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Resume" }));
    expect(await screen.findByRole("button", { name: "Pause" })).toBeInTheDocument();
    expect(screen.getByText("00:40:00")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Stop" }));
    expect(
      await screen.findByRole("button", { name: "Start studying" }),
    ).toBeInTheDocument();
    expect(screen.getByText("00:00:00")).toBeInTheDocument();
    expect(
      screen.queryByRole("group", { name: "Session controls" }),
    ).not.toBeInTheDocument();
    expect(stateRequests).toEqual(["paused", "studying", "resting"]);
  });

  it("lists the selected day's session times", async () => {
    const sessionsDashboard: DashboardResponse = {
      ...dashboard,
      state: "studying",
      activeSince: "2026-06-06T09:15:00.000Z",
      sessions: [
        {
          date: "2026-06-06",
          startedAt: "2026-06-06T06:00:00.000Z",
          endedAt: "2026-06-06T07:30:00.000Z",
          studiedSeconds: 4500,
          breakCount: 1,
          inProgress: false,
          paused: false,
        },
        {
          date: "2026-06-06",
          startedAt: "2026-06-06T09:15:00.000Z",
          endedAt: "2026-06-06T10:00:00.000Z",
          studiedSeconds: 2700,
          breakCount: 0,
          inProgress: true,
          paused: false,
        },
      ],
      adjustments: [{ date: "2026-06-06", deltaSeconds: 1800 }],
    };
    stubApi(async (input) =>
      String(input).startsWith("/api/leaderboard")
        ? jsonResponse(todayLeaderboard)
        : jsonResponse(sessionsDashboard),
    );
    const user = userEvent.setup();

    render(<App />);

    const list = await screen.findByRole("list", {
      name: "Study sessions on Saturday, June 6, 2026",
    });
    const rows = within(list).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    // A session with a break shows its whole span and only the time studied.
    expect(rows[0]).toHaveTextContent("09:00 – 10:30 · 1 break");
    expect(rows[0]).toHaveTextContent("1h 15m");
    expect(rows[1]).toHaveTextContent("12:15 – now");
    expect(rows[1]).toHaveTextContent("In progress");
    expect(rows[2]).toHaveTextContent("Manual adjustment");
    expect(rows[2]).toHaveTextContent("+30m");

    await user.click(
      screen.getByRole("button", { name: /Friday, June 5, 2026/ }),
    );
    expect(
      screen.queryByRole("list", { name: /Study sessions on/ }),
    ).not.toBeInTheDocument();
  });

  it("edits and saves a note for the selected day", async () => {
    const notedDashboard: DashboardResponse = {
      ...dashboard,
      notes: [{ date: "2026-06-06", text: "Read chapter 4" }],
    };
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.startsWith("/api/leaderboard")) {
          return jsonResponse(todayLeaderboard);
        }
        if (url === "/api/note") {
          const request = JSON.parse(String(init?.body));
          return jsonResponse({ date: request.date, text: request.text });
        }
        return jsonResponse(notedDashboard);
      },
    );
    stubApi(fetchMock);
    const user = userEvent.setup();

    render(<App />);

    const note = await screen.findByLabelText("Daily note");
    expect(note).toHaveValue("Read chapter 4");
    expect(
      screen.getByRole("button", {
        name: /Saturday, June 6, 2026, 3h 42m, note added/i,
      }),
    ).toBeInTheDocument();

    await user.clear(note);
    await user.type(note, "Practice limits");
    await user.click(screen.getByRole("button", { name: "Save note" }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/note",
        expect.objectContaining({
          method: "PUT",
          body: JSON.stringify({
            date: "2026-06-06",
            text: "Practice limits",
          }),
        }),
      ),
    );
    expect(screen.getByRole("button", { name: "Saved" })).toBeDisabled();
  });

  it("opens hidden controls on long press and adds minutes", async () => {
    let adjusted = false;
    const adjustedDashboard: DashboardResponse = {
      ...dashboard,
      currentDay: {
        ...dashboard.currentDay,
        totalSeconds: 15_120,
        sessionCount: 3,
      },
      days: [
        {
          ...dashboard.days[0],
          totalSeconds: 15_120,
          sessionCount: 3,
        },
      ],
    };
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === "/api/admin/users") {
          return jsonResponse({
            users: [{ ...profile, email: "batu@example.com" }],
          });
        }
        if (url === "/api/adjustment") {
          adjusted = true;
          return jsonResponse(adjustedDashboard.currentDay);
        }
        if (url.startsWith("/api/leaderboard")) {
          return jsonResponse(todayLeaderboard);
        }
        if (url.startsWith("/api/dashboard")) {
          return jsonResponse(adjusted ? adjustedDashboard : dashboard);
        }
        return jsonResponse(dashboard);
      },
    );
    stubApi(fetchMock, profile, true);
    const user = userEvent.setup();

    render(<App />);
    const disclaimer = await screen.findByText(
      "Your name and study hours appear on the shared leaderboard.",
    );
    fireEvent.pointerDown(disclaimer);

    expect(
      await screen.findByRole(
        "dialog",
        { name: "Adjust study time" },
        { timeout: 1_500 },
      ),
    ).toBeInTheDocument();
    fireEvent.pointerUp(disclaimer);

    expect(screen.getByRole("button", { name: "Remove" })).toBeDisabled();
    await user.type(screen.getByLabelText("Minutes"), "30");
    await user.click(screen.getByRole("button", { name: "Add" }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/adjustment",
        expect.objectContaining({
          method: "PUT",
          body: JSON.stringify({
            date: "2026-06-06",
            minutes: 30,
            operation: "add",
          }),
        }),
      ),
    );
    expect(await screen.findByText("3 sessions")).toBeInTheDocument();
    expect(
      screen.getByText("06:00 to 05:59, Istanbul time").parentElement,
    ).toHaveTextContent("4h 12m");
  });

  it("lets an admin pick another profile in the hidden controls", async () => {
    const fetchMock = stubApi(
      async (input) => {
        const url = String(input);
        if (url === "/api/admin/users") {
          return jsonResponse({
            users: [
              { ...profile, email: "batu@example.com" },
              { id: "gokce", displayName: "Gökçe", email: "gokce@example.com" },
            ],
          });
        }
        if (url === "/api/adjustment") {
          return jsonResponse(dashboard.currentDay);
        }
        if (url.startsWith("/api/leaderboard")) {
          return jsonResponse(todayLeaderboard);
        }
        return jsonResponse(dashboard);
      },
      profile,
      true,
    );
    const user = userEvent.setup();

    render(<App />);
    const disclaimer = await screen.findByText(
      "Your name and study hours appear on the shared leaderboard.",
    );
    fireEvent.pointerDown(disclaimer);
    await screen.findByRole("dialog", { name: "Adjust study time" }, { timeout: 1_500 });
    fireEvent.pointerUp(disclaimer);

    const picker = screen.getByLabelText("Profile");
    await screen.findByRole("option", { name: "Gökçe · gokce@example.com" });
    expect(picker).toHaveValue(profile.id);
    await user.selectOptions(picker, "gokce");
    await user.type(screen.getByLabelText("Minutes"), "45");
    await user.click(screen.getByRole("button", { name: "Add" }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/adjustment",
        expect.objectContaining({
          body: JSON.stringify({
            userId: "gokce",
            date: "2026-06-06",
            minutes: 45,
            operation: "add",
          }),
        }),
      ),
    );
  });

  it("lets an admin adjust an earlier study day", async () => {
    const fetchMock = stubApi(
      async (input) => {
        const url = String(input);
        if (url === "/api/admin/users") {
          return jsonResponse({ users: [{ ...profile, email: "batu@example.com" }] });
        }
        if (url === "/api/adjustment") {
          return jsonResponse({ date: "2026-06-02", totalSeconds: 1200, sessionCount: 1 });
        }
        if (url.startsWith("/api/leaderboard")) {
          return jsonResponse(todayLeaderboard);
        }
        return jsonResponse(dashboard);
      },
      profile,
      true,
    );
    const user = userEvent.setup();

    render(<App />);
    const disclaimer = await screen.findByText(
      "Your name and study hours appear on the shared leaderboard.",
    );
    fireEvent.pointerDown(disclaimer);
    await screen.findByRole("dialog", { name: "Adjust study time" }, { timeout: 1_500 });
    fireEvent.pointerUp(disclaimer);

    const dateInput = screen.getByLabelText("Date");
    expect(dateInput).toHaveValue("2026-06-06");
    expect(dateInput).toHaveAttribute("min", "2026-06-01");
    expect(dateInput).toHaveAttribute("max", "2026-06-06");

    await user.type(screen.getByLabelText("Minutes"), "20");
    fireEvent.change(dateInput, { target: { value: "" } });
    expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();

    fireEvent.change(dateInput, { target: { value: "2026-06-02" } });
    await user.click(screen.getByRole("button", { name: "Add" }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/adjustment",
        expect.objectContaining({
          body: JSON.stringify({ date: "2026-06-02", minutes: 20, operation: "add" }),
        }),
      ),
    );
    // The calendar moves to the adjusted day so the change is visible.
    expect(await screen.findByText("Tuesday, June 2, 2026")).toBeInTheDocument();
  });

  it("does not open the hidden controls for regular users", async () => {
    stubApi(async (input) =>
      String(input).startsWith("/api/leaderboard")
        ? jsonResponse(todayLeaderboard)
        : jsonResponse(dashboard),
    );

    render(<App />);
    const disclaimer = await screen.findByText(
      "Your name and study hours appear on the shared leaderboard.",
    );
    fireEvent.pointerDown(disclaimer);
    await new Promise((resolve) => setTimeout(resolve, 900));
    fireEvent.pointerUp(disclaimer);

    expect(
      screen.queryByRole("dialog", { name: "Adjust study time" }),
    ).not.toBeInTheDocument();
  });
});
