import { FormEvent, useState } from "react";
import type { UserProfile } from "../../shared/contracts";
import { isUnauthorized, signInWithGoogle } from "../lib/api";
import { GoogleSignInButton } from "./GoogleSignInButton";
import { BookMark } from "./Icons";

interface LoginScreenProps {
  googleClientId: string | null;
  onSignedIn: (user: UserProfile, isAdmin: boolean) => void;
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function LoginScreen({ googleClientId, onSignedIn }: LoginScreenProps) {
  const [credential, setCredential] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function resetSetup() {
    setCredential(null);
    setName("");
  }

  async function handleCredential(nextCredential: string) {
    setPending(true);
    setError(null);

    try {
      const result = await signInWithGoogle({ credential: nextCredential });
      if (result.status === "signed_in") {
        onSignedIn(result.user, result.isAdmin);
        return;
      }
      setCredential(nextCredential);
      setName(result.suggestedName);
    } catch (requestError) {
      setError(errorMessage(requestError, "Could not sign in with Google."));
    } finally {
      setPending(false);
    }
  }

  async function handleSetup(event: FormEvent) {
    event.preventDefault();
    const cleanName = name.trim();
    if (!credential || !cleanName) return;

    setPending(true);
    setError(null);

    try {
      const result = await signInWithGoogle({
        credential,
        profile: { name: cleanName },
      });
      if (result.status === "signed_in") {
        onSignedIn(result.user, result.isAdmin);
      }
    } catch (requestError) {
      if (isUnauthorized(requestError)) resetSetup();
      setError(errorMessage(requestError, "Could not set up your profile."));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="app-shell app-shell--login">
      <header className="brand">
        <BookMark />
        <span>Study</span>
      </header>
      <main className="login-panel">
        <div>
          <h1>Make the hours count.</h1>
          <p>One button to track focused study time, day after day.</p>
        </div>

        {!credential ? (
          googleClientId ? (
            <div className="google-sign-in" aria-busy={pending}>
              <GoogleSignInButton
                clientId={googleClientId}
                onCredential={(next) => void handleCredential(next)}
                onLoadError={() =>
                  setError("Google sign-in could not be loaded. Check your connection.")
                }
              />
              {pending ? <p className="privacy-note">Signing in...</p> : null}
            </div>
          ) : (
            <p className="error-message">Google sign-in is not configured yet.</p>
          )
        ) : (
          <form className="profile-setup" onSubmit={handleSetup}>
            <label htmlFor="profile-name">Your name</label>
            <div className="name-field">
              <input
                id="profile-name"
                name="name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={40}
                autoComplete="name"
                autoFocus
                placeholder="Enter your name"
              />
              <button type="submit" disabled={pending || !name.trim()}>
                {pending ? "Saving..." : "Continue"}
              </button>
            </div>
            <p className="privacy-note">
              This name appears on the shared leaderboard.
            </p>
          </form>
        )}

        {error ? (
          <p className="error-message" role="alert">
            {error}
          </p>
        ) : null}

        {!credential ? (
          <p className="privacy-note">
            Only you can change your study history. Your name and hours appear
            on the shared leaderboard. <a href="/privacy">Privacy policy</a>
          </p>
        ) : (
          <button className="text-button" type="button" onClick={resetSetup}>
            Use a different Google account
          </button>
        )}
      </main>
    </div>
  );
}
