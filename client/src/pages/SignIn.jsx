import { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { authApi } from "../lib/api";

export default function SignIn() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuth();

  const [form, setForm] = useState({ email: "", password: "" });
  const [resetForm, setResetForm] = useState({
    otp: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [flow, setFlow] = useState("signin");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // After login, go back to where they came from (or home)
  const from = location.state?.from || "/";

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await authApi.login(form.email, form.password);
      login(res.data.token, res.data.user);
      navigate(from, { replace: true });
    } catch (err) {
      setError(err.response?.data?.detail || "Invalid email or password.");
    } finally {
      setLoading(false);
    }
  };

  const handleRequestReset = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    setLoading(true);
    try {
      await authApi.requestPasswordReset(form.email);
      setFlow("reset");
      setSuccess(
        "If an account with that email exists, a reset code has been sent."
      );
    } catch (err) {
      setError(
        err.response?.data?.detail || "Unable to request a reset code. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    if (resetForm.newPassword !== resetForm.confirmPassword) {
      setError("The passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      await authApi.resetPassword(form.email, resetForm.otp, resetForm.newPassword);
      setFlow("signin");
      setForm((current) => ({ ...current, password: "" }));
      setResetForm({ otp: "", newPassword: "", confirmPassword: "" });
      setSuccess("Password reset successfully. You can now sign in.");
    } catch (err) {
      setError(
        err.response?.data?.detail || "Unable to reset your password. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  const showSignin = () => {
    setFlow("signin");
    setError("");
    setSuccess("");
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#f4f6f3]">
      <div aria-hidden="true" className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full bg-[#dce9df] blur-3xl lg:hidden" />
      <div className="relative mx-auto grid min-h-screen max-w-7xl grid-cols-1 lg:grid-cols-2">
        <aside className="relative hidden flex-col overflow-hidden bg-[#17362d] px-12 py-10 text-white lg:flex xl:px-16">
          <div aria-hidden="true" className="absolute -right-32 top-20 h-96 w-96 rounded-full border border-white/10" />
          <div aria-hidden="true" className="absolute -right-16 top-36 h-64 w-64 rounded-full border border-white/10" />
          <Link to="/welcome" className="relative inline-flex w-fit items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#e6a85a] text-sm font-bold text-[#17362d]">GS</span>
            <span className="text-lg font-semibold tracking-tight">GyanSetu</span>
          </Link>
          <div className="relative my-auto max-w-lg py-16">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#e6a85a]">A space for reflection</p>
            <h2 className="mt-6 text-4xl font-semibold leading-tight tracking-tight xl:text-5xl">
              Timeless wisdom for the questions you carry.
            </h2>
            <p className="mt-6 max-w-md text-base leading-7 text-white/65">
              Explore meaningful teachings, ask what matters, and find a little more clarity in your everyday life.
            </p>
          </div>
          <p className="relative text-xs text-white/45">Thoughtful guidance · Grounded in scripture</p>
        </aside>

        <main className="flex min-h-screen items-center justify-center px-4 py-8 sm:px-8">
          <div className="w-full max-w-md">
            <div className="mb-7 text-center">
              <Link to="/welcome" className="mb-5 inline-flex items-center gap-2 lg:hidden">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#17362d] text-sm font-bold text-white">GS</span>
                <span className="text-lg font-semibold text-slate-900">GyanSetu</span>
              </Link>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                {flow === "signin"
                  ? "Welcome back"
                  : flow === "forgot"
                    ? "Reset your password"
                    : "Choose a new password"}
              </h1>
              <p className="mt-2 text-sm leading-6 text-slate-500">
                {flow === "signin"
                  ? "Sign in to continue your journey"
                  : flow === "forgot"
                    ? "We’ll email you a code to verify your account"
                    : `Enter the reset code sent to ${form.email}`}
              </p>
            </div>

            <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-[0_20px_60px_rgba(23,54,45,0.08)] sm:p-8">
          {error && (
            <div className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">
              {error}
            </div>
          )}
          {success && (
            <div className="mb-4 rounded-xl bg-green-50 px-4 py-3 text-sm text-green-700">
              {success}
            </div>
          )}

          {flow === "signin" && (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Email
                </label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-700 outline-none placeholder:text-slate-400 focus:border-[#6b927f] focus:ring-2 focus:ring-[#6b927f]/15"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Password
                </label>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-700 outline-none placeholder:text-slate-400 focus:border-[#6b927f] focus:ring-2 focus:ring-[#6b927f]/15"
                />
              </div>

              <div className="text-right">
                <button
                  type="button"
                  onClick={() => {
                    setFlow("forgot");
                    setError("");
                    setSuccess("");
                  }}
                  className="text-sm font-medium text-emerald-800 hover:underline"
                >
                  Forgot password?
                </button>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-[#17362d] py-3 text-sm font-semibold text-white transition hover:bg-[#20483c] disabled:opacity-60"
              >
                {loading ? "Signing in…" : "Sign In"}
              </button>
            </form>
          )}

          {flow === "forgot" && (
            <form onSubmit={handleRequestReset} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Email
                </label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-700 outline-none placeholder:text-slate-400 focus:border-[#6b927f] focus:ring-2 focus:ring-[#6b927f]/15"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-[#17362d] py-3 text-sm font-semibold text-white transition hover:bg-[#20483c] disabled:opacity-60"
              >
                {loading ? "Sending code…" : "Send Reset Code"}
              </button>
              <button
                type="button"
                onClick={showSignin}
                className="w-full text-center text-sm text-slate-500 hover:text-slate-700"
              >
                Back to sign in
              </button>
            </form>
          )}

          {flow === "reset" && (
            <form onSubmit={handleResetPassword} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Reset code
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  minLength={6}
                  maxLength={6}
                  value={resetForm.otp}
                  onChange={(e) =>
                    setResetForm({
                      ...resetForm,
                      otp: e.target.value.replace(/\D/g, ""),
                    })
                  }
                  placeholder="6-digit code"
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 text-center text-lg font-semibold tracking-[0.35em] text-slate-700 outline-none placeholder:text-slate-400 focus:border-[#6b927f] focus:ring-2 focus:ring-[#6b927f]/15"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  New password
                </label>
                <input
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={6}
                  maxLength={72}
                  value={resetForm.newPassword}
                  onChange={(e) =>
                    setResetForm({ ...resetForm, newPassword: e.target.value })
                  }
                  placeholder="At least 6 characters"
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-700 outline-none placeholder:text-slate-400 focus:border-[#6b927f] focus:ring-2 focus:ring-[#6b927f]/15"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Confirm new password
                </label>
                <input
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={6}
                  maxLength={72}
                  value={resetForm.confirmPassword}
                  onChange={(e) =>
                    setResetForm({
                      ...resetForm,
                      confirmPassword: e.target.value,
                    })
                  }
                  placeholder="Enter your new password again"
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-700 outline-none placeholder:text-slate-400 focus:border-[#6b927f] focus:ring-2 focus:ring-[#6b927f]/15"
                />
              </div>
              <button
                type="submit"
                disabled={loading || resetForm.otp.length !== 6}
                className="w-full rounded-xl bg-[#17362d] py-3 text-sm font-semibold text-white transition hover:bg-[#20483c] disabled:opacity-60"
              >
                {loading ? "Updating password…" : "Reset Password"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setFlow("forgot");
                  setError("");
                  setSuccess("");
                  setResetForm({ otp: "", newPassword: "", confirmPassword: "" });
                }}
                className="w-full text-center text-sm text-slate-500 hover:text-slate-700"
              >
                Request another code
              </button>
            </form>
          )}

          {flow === "signin" && (
            <p className="mt-5 text-center text-sm text-slate-500">
              Don&apos;t have an account?{" "}
              <Link
                to="/sign-up"
                className="font-medium text-emerald-800 hover:underline"
              >
                Sign Up
              </Link>
            </p>
          )}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}