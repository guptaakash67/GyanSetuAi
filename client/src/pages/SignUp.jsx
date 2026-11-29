import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { authApi } from "../lib/api";
import appConfig from "../data/app-config.json";

export default function SignUp() {
  const navigate = useNavigate();
  const [step, setStep] = useState("signup"); // "signup" | "otp"
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [otp, setOtp] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Countdown timer for resend
  const [countdown, setCountdown] = useState(appConfig.otpCountdownSeconds);
  const [canResend, setCanResend] = useState(false);

  // Start countdown when OTP step begins
  useEffect(() => {
    if (step !== "otp") return;

    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          setCanResend(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [step]);

  // Step 1 — submit signup, trigger OTP email
  const handleSignup = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await authApi.signup(form.name, form.email, form.password);
      setSuccess(`OTP sent to ${form.email}. Check your inbox.`);
      setCountdown(appConfig.otpCountdownSeconds);
      setCanResend(false);
      setStep("otp");
    } catch (err) {
      setError(err.response?.data?.detail || "Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  // Resend OTP
  const handleResend = async () => {
    setError("");
    setSuccess("");
    setLoading(true);
    try {
      await authApi.signup(form.name, form.email, form.password);
      setCountdown(appConfig.otpCountdownSeconds);
      setCanResend(false);
      setSuccess("New OTP sent to your email.");
      setOtp("");
      // Restart countdown
      setStep("signup");
      setTimeout(() => setStep("otp"), 0);
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to resend OTP.");
    } finally {
      setLoading(false);
    }
  };

  // Step 2 — verify OTP
  const handleVerify = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await authApi.verifyOTP(form.email, otp);
      navigate("/sign-in", { replace: true });
    } catch (err) {
      setError(err.response?.data?.detail || "Invalid or expired OTP.");
    } finally {
      setLoading(false);
    }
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
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#e6a85a]">Begin your journey</p>
            <h2 className="mt-6 text-4xl font-semibold leading-tight tracking-tight xl:text-5xl">
              A thoughtful space to explore life’s deeper questions.
            </h2>
            <p className="mt-6 max-w-md text-base leading-7 text-white/65">
              Create an account to chat with scripture-guided wisdom and keep the insights that matter to you.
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
                {step === "signup" ? "Create your account" : "Verify your email"}
              </h1>
              <p className="mt-2 text-sm leading-6 text-slate-500">
                {step === "signup"
                  ? "Begin your spiritual journey today"
                  : `We sent a 6-digit code to ${form.email}`}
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

          {/* ── Step 1: Signup form ── */}
          {step === "signup" && (
            <form onSubmit={handleSignup} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="First Last"
                  autoComplete="name"
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-700 outline-none placeholder:text-slate-400 focus:border-[#6b927f] focus:ring-2 focus:ring-[#6b927f]/15"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Email
                </label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="you@example.com"
                  autoComplete="email"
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
                  minLength={6}
                  autoComplete="new-password"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder="Min 6 characters"
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-700 outline-none placeholder:text-slate-400 focus:border-[#6b927f] focus:ring-2 focus:ring-[#6b927f]/15"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-[#17362d] py-3 text-sm font-semibold text-white transition hover:bg-[#20483c] disabled:opacity-60"
              >
                {loading ? "Sending OTP…" : "Create Account"}
              </button>
            </form>
          )}

          {/* ── Step 2: OTP verification ── */}
          {step === "otp" && (
            <form onSubmit={handleVerify} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Enter OTP
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  minLength={6}
                  required
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                  placeholder="6-digit code"
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 text-center text-2xl font-bold tracking-[0.35em] text-slate-900 outline-none focus:border-[#6b927f] focus:ring-2 focus:ring-[#6b927f]/15"
                />
              </div>

              <button
                type="submit"
                disabled={loading || otp.length !== 6}
                className="w-full rounded-xl bg-[#17362d] py-3 text-sm font-semibold text-white transition hover:bg-[#20483c] disabled:opacity-60"
              >
                {loading ? "Verifying…" : "Verify & Continue"}
              </button>

              {/* Resend OTP */}
              <div className="text-center text-sm">
                {canResend ? (
                  <button
                    type="button"
                    onClick={handleResend}
                    disabled={loading}
                    className="font-medium text-emerald-800 hover:underline disabled:opacity-50"
                  >
                    Resend OTP
                  </button>
                ) : (
                  <p className="text-slate-500">
                    Resend OTP in{" "}
                    <span className="font-semibold text-emerald-800">{countdown}s</span>
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => { setStep("signup"); setError(""); setSuccess(""); setOtp(""); }}
                className="w-full text-center text-sm text-slate-500 hover:text-slate-700"
              >
                ← Back to signup
              </button>
            </form>
          )}

          <p className="mt-5 text-center text-sm text-slate-500">
            Already have an account?{" "}
            <Link to="/sign-in" className="font-medium text-emerald-800 hover:underline">
              Sign In
            </Link>
          </p>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}