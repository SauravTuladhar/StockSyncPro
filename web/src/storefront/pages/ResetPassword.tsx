import { FormEvent, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { customerApi } from "../api/customerClient";
import { useToast } from "../../lib/toast";

export default function ResetPassword() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const token = params.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (password !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }
    setSubmitting(true);
    try {
      await customerApi.post("/reset-password", { token, password });
      toast.success("Password updated. Please log in.");
      navigate("/login");
    } catch (err: any) {
      setError(err.response?.data?.error ?? "Failed to reset password");
    } finally {
      setSubmitting(false);
    }
  };

  if (!token) {
    return (
      <div className="fade-in" style={{ maxWidth: 380, margin: "0 auto" }}>
        <h1>Reset Password</h1>
        <p className="error-text">Missing or invalid reset link.</p>
        <p>
          <Link to="/forgot-password">Request a new one</Link>
        </p>
      </div>
    );
  }

  return (
    <div className="fade-in" style={{ maxWidth: 380, margin: "0 auto" }}>
      <h1>Reset Password</h1>
      <form className="card slide-up" onSubmit={onSubmit}>
        <label>
          New password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={6} required />
        </label>
        <label>
          Confirm password
          <input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} minLength={6} required />
        </label>
        {error && (
          <p className="error-text">
            {error} <Link to="/forgot-password">Request a new link</Link>
          </p>
        )}
        <button type="submit" disabled={submitting} style={{ width: "100%" }}>
          {submitting ? "Updating…" : "Update password"}
        </button>
      </form>
    </div>
  );
}
