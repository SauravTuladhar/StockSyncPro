import { FormEvent, useState } from "react";
import { Link } from "react-router-dom";
import { customerApi } from "../api/customerClient";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      // The server always returns this same generic response whether or not the email
      // matched an account, so there's nothing to branch on here either - it would defeat
      // the point if this page revealed account existence some other way.
      await customerApi.post("/forgot-password", { email });
    } finally {
      setSubmitting(false);
      setSent(true);
    }
  };

  return (
    <div className="fade-in" style={{ maxWidth: 380, margin: "0 auto" }}>
      <h1>Forgot Password</h1>
      {sent ? (
        <div className="card slide-up">
          <p>If an account exists for that email, a reset link has been sent.</p>
          <p>
            <Link to="/login">Back to log in</Link>
          </p>
        </div>
      ) : (
        <form className="card slide-up" onSubmit={onSubmit}>
          <label>
            Email
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <button type="submit" disabled={submitting} style={{ width: "100%" }}>
            {submitting ? "Sending…" : "Send reset link"}
          </button>
        </form>
      )}
    </div>
  );
}
