import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../../lib/toast";

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [email, setEmail] = useState("admin@stocksync.local");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await login(email, password);
      navigate("/admin");
    } catch {
      setError("Invalid email or password");
      toast.error("Invalid email or password");
    }
  };

  return (
    <div className="login-page">
      <form className="login-box slide-up" onSubmit={onSubmit}>
        <h1>StockSync Pro</h1>
        <label>
          Email
          <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required />
        </label>
        <label>
          Password
          <input value={password} onChange={(e) => setPassword(e.target.value)} type="password" required />
        </label>
        {error && <p className="error-text">{error}</p>}
        <button type="submit" style={{ width: "100%" }}>
          Log in
        </button>
      </form>
    </div>
  );
}
