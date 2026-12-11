import { useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Eye, EyeOff, LogIn } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { errorMessage } from "@/lib/supabase";
import { PhotoBackground } from "@/layout/AppShell";
import { QsLogo } from "@/components/Brand";
import { SignInAction } from "@/glass/buttons";
import { useGlassOn } from "@/glass/useGlass";

export default function Login() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Liquid Glass: the button signs in itself (Signing in, then Signed in), and a band of navy and
  // red turns the page to Home behind it. The form only stops the browser's own submit.
  const glass = useGlassOn();
  const goOn = () => {
    const from = (location.state as { from?: string } | null)?.from;
    navigate(from && from !== "/login" ? from : "/", { replace: true });
  };
  async function glassSignIn() {
    setError("");
    if (!email.trim() || !password) {
      setError("Type your work email or username and your password.");
      throw new Error("missing");
    }
    try {
      await signIn(email, password);
    } catch (err) {
      setError(errorMessage(err));
      throw err;
    }
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (glass) return;
    setError("");
    setBusy(true);
    try {
      await signIn(email, password);
      const from = (location.state as { from?: string } | null)?.from;
      navigate(from && from !== "/login" ? from : "/", { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <PhotoBackground>
      <div className="auth-wrap">
        <form className="auth-card glass-strong" onSubmit={submit}>
          <div className="auth-brand">
            <QsLogo size={104} className="auth-logo" />
            <h1 className="sr-only">Northcroft QS Team</h1>
            <p className="lead">QS team workspace</p>
          </div>
          <div className="stack" style={{ gap: 14 }}>
            <label className="field">
              <span>Work email or username</span>
              <input
                className="input"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                inputMode="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@northcroftme.com"
                required
              />
            </label>
            <label className="field">
              <span>Password</span>
              <div style={{ position: "relative" }}>
                <input
                  className="input"
                  type={show ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  style={{ paddingRight: 48 }}
                />
                <button
                  type="button"
                  className="icon-btn small plain"
                  onClick={() => setShow((s) => !s)}
                  aria-label={show ? "Hide password" : "Show password"}
                  style={{ position: "absolute", right: 6, top: 6 }}
                >
                  {show ? <EyeOff /> : <Eye />}
                </button>
              </div>
            </label>
            {error && (
              <div className="pill red lg" role="alert" style={{ height: "auto", padding: "8px 12px", whiteSpace: "normal" }}>
                {error}
              </div>
            )}
            {glass ? (
              <SignInAction onAction={glassSignIn} change={goOn} icon={<LogIn />}>
                Sign in
              </SignInAction>
            ) : (
              <button className="btn primary large btn-wide" disabled={busy} type="submit">
                <LogIn /> {busy ? "Signing in..." : "Sign in"}
              </button>
            )}
            <p className="muted small" style={{ textAlign: "center" }}>
              Forgot your password? Ask Hassan to reset it for you.
            </p>
          </div>
        </form>
      </div>
    </PhotoBackground>
  );
}
