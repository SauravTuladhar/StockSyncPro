import { FormEvent, useEffect, useState } from "react";
import { api } from "../api/client";
import { formatCurrency } from "../../lib/currency";
import { useToast } from "../../lib/toast";
import { useConfirm } from "../../lib/confirm";
import { SkeletonTable } from "../../lib/skeleton";

type CouponType = "PERCENT" | "FLAT";

interface Coupon {
  id: string;
  code: string;
  type: CouponType;
  value: string;
  minOrderTotal: string | null;
  maxUses: number | null;
  usedCount: number;
  expiresAt: string | null;
  isActive: boolean;
}

const empty = { code: "", type: "PERCENT" as CouponType, value: "", minOrderTotal: "", maxUses: "", expiresAt: "" };

// expiresAt comes back as a full ISO datetime; <input type="date"> needs just yyyy-mm-dd.
const toDateInput = (iso: string | null) => (iso ? iso.slice(0, 10) : "");

export default function Coupons() {
  const toast = useToast();
  const confirm = useConfirm();
  const [coupons, setCoupons] = useState<Coupon[] | null>(null);
  const [form, setForm] = useState(empty);
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState(empty);

  const load = () => {
    api.get("/coupons").then((res) => setCoupons(res.data));
  };
  useEffect(load, []);

  const toPayload = (f: typeof empty) => ({
    code: f.code,
    type: f.type,
    value: Number(f.value),
    minOrderTotal: f.minOrderTotal ? Number(f.minOrderTotal) : undefined,
    maxUses: f.maxUses ? Number(f.maxUses) : undefined,
    expiresAt: f.expiresAt || undefined,
  });

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await api.post("/coupons", toPayload(form));
      setForm(empty);
      load();
      toast.success("Coupon created");
    } catch (err: any) {
      const message = err.response?.data?.error ?? "Failed to save coupon";
      setError(message);
      toast.error(message);
    }
  };

  const startEdit = (c: Coupon) => {
    setEditingId(c.id);
    setEditForm({
      code: c.code,
      type: c.type,
      value: c.value,
      minOrderTotal: c.minOrderTotal ?? "",
      maxUses: c.maxUses?.toString() ?? "",
      expiresAt: toDateInput(c.expiresAt),
    });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditForm(empty);
  };

  const saveEdit = async (id: string) => {
    setError("");
    try {
      await api.put(`/coupons/${id}`, toPayload(editForm));
      cancelEdit();
      load();
      toast.success("Coupon updated");
    } catch (err: any) {
      const message = err.response?.data?.error ?? "Failed to save coupon";
      setError(message);
      toast.error(message);
    }
  };

  const toggleActive = async (c: Coupon) => {
    try {
      await api.put(`/coupons/${c.id}`, { isActive: !c.isActive });
      load();
      toast.success(c.isActive ? "Coupon deactivated" : "Coupon activated");
    } catch (err: any) {
      toast.error(err.response?.data?.error ?? "Failed to update coupon");
    }
  };

  const remove = async (id: string) => {
    const ok = await confirm({ message: "Delete this coupon?", danger: true, confirmLabel: "Delete" });
    if (!ok) return;
    try {
      await api.delete(`/coupons/${id}`);
      load();
      toast.success("Coupon deleted");
    } catch (err: any) {
      toast.error(err.response?.data?.error ?? "Failed to delete coupon");
    }
  };

  const formatValue = (c: Pick<Coupon, "type" | "value">) => (c.type === "PERCENT" ? `${Number(c.value)}%` : formatCurrency(c.value));

  return (
    <div className="fade-in">
      <h2>Coupons</h2>

      <form className="inline card" onSubmit={onSubmit}>
        <input placeholder="Code" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} required />
        <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as CouponType })}>
          <option value="PERCENT">Percent off</option>
          <option value="FLAT">Flat amount off</option>
        </select>
        <input
          placeholder={form.type === "PERCENT" ? "Value (%)" : "Value"}
          type="number"
          step="0.01"
          value={form.value}
          onChange={(e) => setForm({ ...form, value: e.target.value })}
          required
        />
        <input
          placeholder="Min order total (optional)"
          type="number"
          step="0.01"
          value={form.minOrderTotal}
          onChange={(e) => setForm({ ...form, minOrderTotal: e.target.value })}
        />
        <input
          placeholder="Max uses (optional)"
          type="number"
          step="1"
          value={form.maxUses}
          onChange={(e) => setForm({ ...form, maxUses: e.target.value })}
        />
        <input
          type="date"
          value={form.expiresAt}
          onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
          title="Expires on (optional)"
        />
        <button type="submit">Add Coupon</button>
      </form>
      {error && <p className="error-text">{error}</p>}

      {coupons === null && <SkeletonTable rows={5} cols={7} />}

      {coupons !== null && (
        <table>
          <thead>
            <tr>
              <th>Code</th>
              <th>Discount</th>
              <th>Min Order</th>
              <th>Uses</th>
              <th>Expires</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {coupons.map((c) =>
              editingId === c.id ? (
                <tr key={c.id}>
                  <td>
                    <input value={editForm.code} onChange={(e) => setEditForm({ ...editForm, code: e.target.value })} required />
                  </td>
                  <td style={{ display: "flex", gap: "0.5rem" }}>
                    <select value={editForm.type} onChange={(e) => setEditForm({ ...editForm, type: e.target.value as CouponType })}>
                      <option value="PERCENT">%</option>
                      <option value="FLAT">Flat</option>
                    </select>
                    <input
                      type="number"
                      step="0.01"
                      value={editForm.value}
                      onChange={(e) => setEditForm({ ...editForm, value: e.target.value })}
                      required
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      step="0.01"
                      value={editForm.minOrderTotal}
                      onChange={(e) => setEditForm({ ...editForm, minOrderTotal: e.target.value })}
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      step="1"
                      value={editForm.maxUses}
                      onChange={(e) => setEditForm({ ...editForm, maxUses: e.target.value })}
                    />
                  </td>
                  <td>
                    <input type="date" value={editForm.expiresAt} onChange={(e) => setEditForm({ ...editForm, expiresAt: e.target.value })} />
                  </td>
                  <td>
                    <span className={`badge ${c.isActive ? "ok" : "low"}`}>{c.isActive ? "Active" : "Inactive"}</span>
                  </td>
                  <td>
                    <button onClick={() => saveEdit(c.id)}>Save</button>
                    <button className="secondary" onClick={cancelEdit}>Cancel</button>
                  </td>
                </tr>
              ) : (
                <tr key={c.id}>
                  <td>{c.code}</td>
                  <td>{formatValue(c)}</td>
                  <td>{c.minOrderTotal ? formatCurrency(c.minOrderTotal) : "—"}</td>
                  <td>
                    {c.usedCount}
                    {c.maxUses ? ` / ${c.maxUses}` : ""}
                  </td>
                  <td>{c.expiresAt ? new Date(c.expiresAt).toLocaleDateString() : "—"}</td>
                  <td>
                    <span className={`badge ${c.isActive ? "ok" : "low"}`}>{c.isActive ? "Active" : "Inactive"}</span>
                  </td>
                  <td>
                    <button className="secondary" onClick={() => startEdit(c)}>Edit</button>
                    <button className="secondary" onClick={() => toggleActive(c)}>{c.isActive ? "Deactivate" : "Activate"}</button>
                    <button className="danger" onClick={() => remove(c.id)}>Delete</button>
                  </td>
                </tr>
              )
            )}
            {coupons.length === 0 && (
              <tr>
                <td colSpan={7}>No coupons yet</td>
              </tr>
            )}
          </tbody>
        </table>
      )}
    </div>
  );
}
