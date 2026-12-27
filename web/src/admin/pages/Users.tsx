import { FormEvent, useEffect, useState } from "react";
import { api } from "../api/client";
import { useToast } from "../../lib/toast";
import { useConfirm } from "../../lib/confirm";
import { SkeletonTable } from "../../lib/skeleton";

interface User { id: string; name: string; email: string; role: string }

const roles = ["ADMIN", "MANAGER", "CASHIER", "WEBSITE_MANAGER"];

export default function Users() {
  const [users, setUsers] = useState<User[] | null>(null);
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "CASHIER" });
  const [error, setError] = useState("");
  const toast = useToast();
  const confirm = useConfirm();

  const load = () => {
    api.get("/users").then((res) => setUsers(res.data));
  };
  useEffect(load, []);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await api.post("/users", form);
      setForm({ name: "", email: "", password: "", role: "CASHIER" });
      toast.success("User created");
      load();
    } catch (err: any) {
      const message = err.response?.data?.error ?? "Failed to create user";
      setError(message);
      toast.error(message);
    }
  };

  const remove = async (id: string) => {
    const ok = await confirm({ message: "Delete this user?", danger: true, confirmLabel: "Delete" });
    if (!ok) return;
    await api.delete(`/users/${id}`);
    toast.success("User deleted");
    load();
  };

  return (
    <div className="fade-in">
      <h2>Users</h2>

      <form className="inline card" onSubmit={onSubmit}>
        <input placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
        <input placeholder="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
        <input placeholder="Password" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
        <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
          {roles.map((r) => (
            <option key={r} value={r}>{r}</option>
          ))}
        </select>
        <button type="submit">Add User</button>
      </form>
      {error && <p className="error-text">{error}</p>}

      {users === null ? (
        <SkeletonTable rows={5} cols={4} />
      ) : (
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Role</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>{u.name}</td>
                <td>{u.email}</td>
                <td>{u.role}</td>
                <td>
                  <button className="danger" onClick={() => remove(u.id)}>Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
