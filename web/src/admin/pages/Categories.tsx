import { FormEvent, useEffect, useState } from "react";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../../lib/toast";
import { useConfirm } from "../../lib/confirm";
import { SkeletonTable } from "../../lib/skeleton";

interface Category { id: string; name: string; parentId?: string | null }

const empty = { name: "", parentId: "" };

export default function Categories() {
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const canWrite = user?.role === "ADMIN" || user?.role === "MANAGER";
  const [categories, setCategories] = useState<Category[] | null>(null);
  const [form, setForm] = useState(empty);
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState(empty);

  const load = () => {
    api.get("/categories").then((res) => setCategories(res.data));
  };
  useEffect(load, []);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await api.post("/categories", {
        name: form.name,
        parentId: form.parentId || undefined,
      });
      setForm(empty);
      load();
      toast.success("Category created");
    } catch (err: any) {
      const message = err.response?.data?.error ?? "Failed to save category";
      setError(message);
      toast.error(message);
    }
  };

  const startEdit = (c: Category) => {
    setEditingId(c.id);
    setEditForm({ name: c.name, parentId: c.parentId ?? "" });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditForm(empty);
  };

  const saveEdit = async (id: string) => {
    setError("");
    try {
      await api.put(`/categories/${id}`, {
        name: editForm.name,
        parentId: editForm.parentId || null,
      });
      cancelEdit();
      load();
      toast.success("Category updated");
    } catch (err: any) {
      const message = err.response?.data?.error ?? "Failed to save category";
      setError(message);
      toast.error(message);
    }
  };

  const remove = async (id: string) => {
    const ok = await confirm({ message: "Delete this category?", danger: true, confirmLabel: "Delete" });
    if (!ok) return;
    try {
      await api.delete(`/categories/${id}`);
      load();
      toast.success("Category deleted");
    } catch (err: any) {
      toast.error(err.response?.data?.error ?? "Failed to delete category");
    }
  };

  const parentName = (parentId?: string | null) => (categories ?? []).find((c) => c.id === parentId)?.name ?? "—";

  return (
    <div className="fade-in">
      <h2>Categories</h2>

      {canWrite && (
        <form className="inline card" onSubmit={onSubmit}>
          <input placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          <select value={form.parentId} onChange={(e) => setForm({ ...form, parentId: e.target.value })}>
            <option value="">No parent</option>
            {(categories ?? []).map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <button type="submit">Add Category</button>
        </form>
      )}
      {error && <p className="error-text">{error}</p>}

      {categories === null && <SkeletonTable rows={5} cols={canWrite ? 3 : 2} />}

      {categories !== null && (
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Parent</th>
            {canWrite && <th></th>}
          </tr>
        </thead>
        <tbody>
          {categories.map((c) => (
            <tr key={c.id}>
              {editingId === c.id ? (
                <>
                  <td>
                    <input value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} required />
                  </td>
                  <td>
                    <select value={editForm.parentId} onChange={(e) => setEditForm({ ...editForm, parentId: e.target.value })}>
                      <option value="">No parent</option>
                      {categories.filter((p) => p.id !== c.id).map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                  </td>
                  {canWrite && (
                    <td>
                      <button onClick={() => saveEdit(c.id)}>Save</button>
                      <button className="secondary" onClick={cancelEdit}>Cancel</button>
                    </td>
                  )}
                </>
              ) : (
                <>
                  <td>{c.name}</td>
                  <td>{parentName(c.parentId)}</td>
                  {canWrite && (
                    <td>
                      <button className="secondary" onClick={() => startEdit(c)}>Edit</button>
                      <button className="danger" onClick={() => remove(c.id)}>Delete</button>
                    </td>
                  )}
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      )}
    </div>
  );
}
