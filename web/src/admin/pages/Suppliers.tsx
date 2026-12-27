import { FormEvent, useEffect, useState } from "react";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../../lib/toast";
import { useConfirm } from "../../lib/confirm";
import { SkeletonTable } from "../../lib/skeleton";

interface Supplier {
  id: string;
  name: string;
  contactName?: string | null;
  email?: string | null;
  phone?: string | null;
  leadTimeDays?: number | null;
}

const empty = { name: "", contactName: "", email: "", phone: "", leadTimeDays: "" };

export default function Suppliers() {
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const canWrite = user?.role === "ADMIN" || user?.role === "MANAGER";
  const [suppliers, setSuppliers] = useState<Supplier[] | null>(null);
  const [form, setForm] = useState(empty);

  const load = () => {
    api.get("/suppliers").then((res) => setSuppliers(res.data));
  };
  useEffect(load, []);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await api.post("/suppliers", {
      name: form.name,
      contactName: form.contactName || undefined,
      email: form.email || undefined,
      phone: form.phone || undefined,
      leadTimeDays: form.leadTimeDays ? Number(form.leadTimeDays) : undefined,
    });
    setForm(empty);
    load();
    toast.success("Supplier created");
  };

  const remove = async (id: string) => {
    const ok = await confirm({ message: "Delete this supplier?", danger: true, confirmLabel: "Delete" });
    if (!ok) return;
    await api.delete(`/suppliers/${id}`);
    load();
    toast.success("Supplier deleted");
  };

  return (
    <div className="fade-in">
      <h2>Suppliers</h2>

      {canWrite && (
        <form className="inline card" onSubmit={onSubmit}>
          <input placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          <input placeholder="Contact name" value={form.contactName} onChange={(e) => setForm({ ...form, contactName: e.target.value })} />
          <input placeholder="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <input placeholder="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          <input placeholder="Lead time (days)" type="number" value={form.leadTimeDays} onChange={(e) => setForm({ ...form, leadTimeDays: e.target.value })} style={{ width: 140 }} />
          <button type="submit">Add Supplier</button>
        </form>
      )}

      {suppliers === null && <SkeletonTable rows={5} cols={canWrite ? 6 : 5} />}

      {suppliers !== null && (
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Contact</th>
            <th>Email</th>
            <th>Phone</th>
            <th>Lead Time</th>
            {canWrite && <th></th>}
          </tr>
        </thead>
        <tbody>
          {suppliers.map((s) => (
            <tr key={s.id}>
              <td>{s.name}</td>
              <td>{s.contactName ?? "—"}</td>
              <td>{s.email ?? "—"}</td>
              <td>{s.phone ?? "—"}</td>
              <td>{s.leadTimeDays != null ? `${s.leadTimeDays}d` : "—"}</td>
              {canWrite && (
                <td>
                  <button className="danger" onClick={() => remove(s.id)}>Delete</button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      )}
    </div>
  );
}
