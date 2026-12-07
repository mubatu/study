import type {
  AuthSessionResponse,
  GoogleSignInResponse,
  UserProfile,
} from "../../shared/contracts";
import { createSession, endSession, getSessionUser } from "../lib/auth";
import type { Env } from "../lib/env";
import { verifyGoogleIdToken } from "../lib/googleIdToken";
import { HttpError, json, readJson } from "../lib/http";
import { normalizeProfileName } from "../lib/validation";

interface GoogleSignInBody {
  credential?: unknown;
  profile?: { name?: unknown };
}

interface UserRow {
  id: string;
  display_name: string;
  is_admin: number;
}

function toProfile(row: UserRow): UserProfile {
  return { id: row.id, displayName: row.display_name };
}

async function findLinkedUser(
  env: Env,
  googleSub: string,
): Promise<UserRow | null> {
  return env.DB.prepare(
    "SELECT id, display_name, is_admin FROM users WHERE google_sub = ?",
  )
    .bind(googleSub)
    .first<UserRow>();
}

export async function postGoogleSignIn(
  request: Request,
  env: Env,
): Promise<Response> {
  const clientId = env.GOOGLE_CLIENT_ID;
  if (!clientId) {
    throw new HttpError(503, "Google sign-in is not configured.");
  }

  const body = await readJson<GoogleSignInBody>(request);
  const identity = await verifyGoogleIdToken(body.credential, clientId);
  const { DB } = env;

  let user = await findLinkedUser(env, identity.sub);

  if (!user) {
    // Every name-only profile is linked to Google now, so a new Google account
    // always gets a new profile.
    if (body.profile === undefined) {
      const response: GoogleSignInResponse = {
        status: "needs_profile",
        suggestedName: Array.from(identity.name.trim()).slice(0, 40).join(""),
      };
      return json(response);
    }

    const normalized = normalizeProfileName(body.profile?.name);
    await DB.prepare(
      `INSERT OR IGNORE INTO users
        (id, name_key, display_name, created_at_ms, google_sub, email)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        crypto.randomUUID(),
        `google:${identity.sub}`,
        normalized.displayName,
        Date.now(),
        identity.sub,
        identity.email,
      )
      .run();

    user = await findLinkedUser(env, identity.sub);
    if (!user) throw new Error("Profile was not available after sign-in.");
  } else {
    await DB.prepare("UPDATE users SET email = ? WHERE id = ?")
      .bind(identity.email, user.id)
      .run();
  }

  const cookie = await createSession(env, request, user.id);
  const response: GoogleSignInResponse = {
    status: "signed_in",
    user: toProfile(user),
    isAdmin: user.is_admin === 1,
  };
  return json(response, { headers: { "Set-Cookie": cookie } });
}

export async function getAuthSession(
  request: Request,
  env: Env,
): Promise<Response> {
  const user = await getSessionUser(env, request);
  const response: AuthSessionResponse = {
    user: user ? { id: user.id, displayName: user.displayName } : null,
    isAdmin: user?.isAdmin ?? false,
    googleClientId: env.GOOGLE_CLIENT_ID || null,
  };
  return json(response);
}

export async function postLogout(
  request: Request,
  env: Env,
): Promise<Response> {
  const cookie = await endSession(env, request);
  return json({ ok: true }, { headers: { "Set-Cookie": cookie } });
}
