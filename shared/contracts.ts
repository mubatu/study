// "paused" keeps the current session's timer value; "resting" means no session.
export type StudyState = "studying" | "paused" | "resting";

export interface UserProfile {
  id: string;
  displayName: string;
}

export interface AuthSessionResponse {
  user: UserProfile | null;
  isAdmin: boolean;
  googleClientId: string | null;
}

export interface AdminUserOption extends UserProfile {
  email: string;
}

export interface AdminUsersResponse {
  users: AdminUserOption[];
}

export interface GoogleSignInRequest {
  credential: string;
  // Sent once a new Google account has picked its leaderboard name.
  profile?: { name: string };
}

export type GoogleSignInResponse =
  | { status: "signed_in"; user: UserProfile; isAdmin: boolean }
  | { status: "needs_profile"; suggestedName: string };

export interface DailyTotal {
  date: string;
  totalSeconds: number;
  sessionCount: number;
}

export interface DailyNote {
  date: string;
  text: string;
}

// One Start-to-Stop study session's part within a single 06:00-to-06:00 study
// day. startedAt/endedAt include breaks; studiedSeconds does not.
export interface StudySessionSpan {
  date: string;
  startedAt: string;
  endedAt: string;
  studiedSeconds: number;
  breakCount: number;
  inProgress: boolean;
  paused: boolean;
}

// Net manual change an admin made to a study day's total.
export interface StudyDayAdjustment {
  date: string;
  deltaSeconds: number;
}

export interface StudyStreakDay {
  date: string;
  // The day reached the 30 minutes a streak needs.
  done: boolean;
}

export interface StudyStreak {
  // Study days in a row with at least 30 minutes, through today when today
  // has them, otherwise through yesterday.
  days: number;
  todayDone: boolean;
  // The longest streak so far, the current one included.
  best: number;
  // The last seven study days, oldest first, ending today.
  week: StudyStreakDay[];
}

export interface DashboardResponse {
  user: UserProfile;
  serverTime: string;
  state: StudyState;
  activeSince: string | null;
  // Timer time already counted in the current session: before activeSince
  // while studying, or the frozen value while paused. 0 while resting.
  carriedSeconds: number;
  currentDay: DailyTotal;
  month: string;
  days: DailyTotal[];
  sessions: StudySessionSpan[];
  adjustments: StudyDayAdjustment[];
  notes: DailyNote[];
  streak: StudyStreak;
}

export interface StateResponse {
  state: StudyState;
  serverTime: string;
  activeSince: string | null;
  carriedSeconds: number;
}

export type StudyAdjustmentOperation = "add" | "remove";

export type LeaderboardPeriod = "today" | "month";

export type LeaderboardStreak = Pick<StudyStreak, "days" | "todayDone">;

export interface LeaderboardEntry {
  rank: number;
  user: UserProfile;
  totalSeconds: number;
  isStudying: boolean;
  streak: LeaderboardStreak;
}

export interface LeaderboardResponse {
  serverTime: string;
  period: LeaderboardPeriod;
  periodStart: string;
  periodEnd: string;
  entries: LeaderboardEntry[];
  currentUser: LeaderboardEntry | null;
}

export interface MonthlyActivityResponse {
  user: UserProfile;
  serverTime: string;
  month: string;
  days: Array<Pick<DailyTotal, "date" | "totalSeconds">>;
}

export interface ApiError {
  error: string;
}
