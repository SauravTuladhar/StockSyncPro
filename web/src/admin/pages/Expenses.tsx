import { FormEvent, useEffect, useState } from "react";
import { api } from "../api/client";
import { formatCurrency } from "../../lib/currency";
import { useToast } from "../../lib/toast";
import { useConfirm } from "../../lib/confirm";
import { SkeletonTable } from "../../lib/skeleton";

interface Category { id: string; name: string }
interface Expense {
  id: string;
  description: string;
  amount: string;
  date: string;
  category: Category;
}

export default function Expenses() {
  const [expenses, setExpenses] = useState<Expense[] | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [form, setForm] = useState({ categoryId: "", description: "", amount: "" });
  const [newCategory, setNewCategory] = useState("");
  const toast = useToast();
  const confirm = useConfirm();

  const load = () => {
    api.get("/expenses").then((res) => setExpenses(res.data));
    api.get("/expenses/categories").then((res) => setCategories(res.data));
  };
  useEffect(load, []);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await api.post("/expenses", { categoryId: form.categoryId, description: form.description, amount: Number(form.amount) });
    setForm({ categoryId: "", description: "", amount: "" });
    toast.success("Expense recorded");
    load();
  };

  const addCategory = async (e: FormEvent) => {
    e.preventDefault();
    if (!newCategory.trim()) return;
    await api.post("/expenses/categories", { name: newCategory.trim() });
    setNewCategory("");
    toast.success("Category added");
    load();
  };

  const remove = async (id: string) => {
    const ok = await confirm({ message: "Delete this expense?", danger: true, confirmLabel: "Delete" });
    if (!ok) return;
    await api.delete(`/expenses/${id}`);
    toast.success("Expense deleted");
    load();
  };

  const total = (expenses ?? []).reduce((sum, e) => sum + Number(e.amount), 0);

  return (
    <div className="fade-in">
      <h2>Expenses</h2>

      <form className="inline card" onSubmit={addCategory}>
        <input placeholder="New expense category" value={newCategory} onChange={(e) => setNewCategory(e.target.value)} />
        <button type="submit">Add Category</button>
      </form>

      <form className="inline card" onSubmit={onSubmit}>
        <select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })} required>
          <option value="">Category…</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <input placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} required />
        <input placeholder="Amount" type="number" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} required />
        <button type="submit">Add Expense</button>
      </form>

      {expenses === null ? (
        <SkeletonTable rows={5} cols={5} />
      ) : (
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Category</th>
              <th>Description</th>
              <th>Amount</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {expenses.map((e) => (
              <tr key={e.id}>
                <td>{new Date(e.date).toLocaleDateString()}</td>
                <td>{e.category.name}</td>
                <td>{e.description}</td>
                <td>{formatCurrency(e.amount)}</td>
                <td>
                  <button className="danger" onClick={() => remove(e.id)}>Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={3} style={{ textAlign: "right", fontWeight: 700 }}>Total</td>
              <td style={{ fontWeight: 700 }}>{formatCurrency(total)}</td>
              <td></td>
            </tr>
          </tfoot>
        </table>
      )}
    </div>
  );
}
