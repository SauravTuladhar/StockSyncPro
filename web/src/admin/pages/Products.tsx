import { Fragment, FormEvent, useEffect, useState } from "react";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import BarcodeScanner from "../components/BarcodeScanner";
import { formatCurrency } from "../../lib/currency";
import { useToast } from "../../lib/toast";
import { useConfirm } from "../../lib/confirm";
import { SkeletonTable } from "../../lib/skeleton";

interface Category { id: string; name: string }
interface Supplier { id: string; name: string }
interface ProductImage { id: string; url: string; position: number }
interface Product {
  id: string;
  sku: string;
  barcode?: string | null;
  name: string;
  price: string;
  cost: string;
  minStock: number;
  reorderPoint: number;
  category?: Category | null;
  supplier?: Supplier | null;
  images: ProductImage[];
}

const empty = { sku: "", barcode: "", name: "", description: "", price: "", cost: "", categoryId: "", supplierId: "", minStock: "0", reorderPoint: "0" };

function ImageManager({ product, onChange }: { product: Product; onChange: () => void }) {
  const toast = useToast();
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");

  const addImage = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await api.post(`/products/${product.id}/images`, { url, position: product.images.length });
      setUrl("");
      onChange();
      toast.success("Image added");
    } catch (err: any) {
      const message = err.response?.data?.error ?? "Failed to add image";
      setError(message);
      toast.error(message);
    }
  };

  const removeImage = async (imageId: string) => {
    await api.delete(`/products/${product.id}/images/${imageId}`);
    onChange();
    toast.success("Image removed");
  };

  return (
    <div style={{ padding: "var(--space-2) 0" }}>
      <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap", marginBottom: "var(--space-2)" }}>
        {product.images.map((img) => (
          <div key={img.id} style={{ textAlign: "center" }}>
            <img src={img.url} alt="" style={{ width: 60, height: 60, objectFit: "cover", borderRadius: 6, display: "block" }} />
            <button className="danger" style={{ marginTop: 4 }} onClick={() => removeImage(img.id)}>Remove</button>
          </div>
        ))}
        {product.images.length === 0 && <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--color-text-muted)" }}>No images yet</p>}
      </div>
      <form className="inline" onSubmit={addImage} style={{ margin: 0 }}>
        <input placeholder="Image URL" value={url} onChange={(e) => setUrl(e.target.value)} style={{ width: 280 }} required />
        <button type="submit">Add Image</button>
      </form>
      {error && <p className="error-text">{error}</p>}
    </div>
  );
}

export default function Products() {
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const canWrite = user?.role === "ADMIN" || user?.role === "MANAGER";
  const [products, setProducts] = useState<Product[] | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [form, setForm] = useState(empty);
  const [error, setError] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);

  const load = () => {
    api.get("/products").then((res) => setProducts(res.data));
    api.get("/categories").then((res) => setCategories(res.data));
    api.get("/suppliers").then((res) => setSuppliers(res.data));
  };

  useEffect(load, []);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await api.post("/products", {
        sku: form.sku,
        barcode: form.barcode || undefined,
        name: form.name,
        description: form.description || undefined,
        price: Number(form.price),
        cost: Number(form.cost),
        categoryId: form.categoryId || undefined,
        supplierId: form.supplierId || undefined,
        minStock: Number(form.minStock),
        reorderPoint: Number(form.reorderPoint),
      });
      setForm(empty);
      load();
      toast.success("Product created");
    } catch (err: any) {
      const message = err.response?.data?.error ?? "Failed to save product";
      setError(message);
      toast.error(message);
    }
  };

  const remove = async (id: string) => {
    const ok = await confirm({ message: "Delete this product?", danger: true, confirmLabel: "Delete" });
    if (!ok) return;
    await api.delete(`/products/${id}`);
    load();
    toast.success("Product deleted");
  };

  return (
    <div className="fade-in">
      <h2>Products</h2>

      {canWrite && (
        <form className="inline card" onSubmit={onSubmit}>
          <input placeholder="SKU" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} required />
          <input placeholder="Barcode" value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} />
          <button type="button" className="secondary" onClick={() => setScanning(true)}>📷 Scan</button>
          <input placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          <input placeholder="Price" type="number" step="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} required />
          <input placeholder="Cost" type="number" step="0.01" value={form.cost} onChange={(e) => setForm({ ...form, cost: e.target.value })} required />
          <select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
            <option value="">No category</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <select value={form.supplierId} onChange={(e) => setForm({ ...form, supplierId: e.target.value })}>
            <option value="">No supplier</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          <input placeholder="Min stock" type="number" value={form.minStock} onChange={(e) => setForm({ ...form, minStock: e.target.value })} style={{ width: 90 }} />
          <input placeholder="Reorder pt" type="number" value={form.reorderPoint} onChange={(e) => setForm({ ...form, reorderPoint: e.target.value })} style={{ width: 90 }} />
          <button type="submit">Add Product</button>
        </form>
      )}
      {error && <p className="error-text">{error}</p>}

      {products === null && <SkeletonTable rows={5} cols={canWrite ? 9 : 8} />}

      {products !== null && (
      <table>
        <thead>
          <tr>
            <th>SKU</th>
            <th>Barcode</th>
            <th>Name</th>
            <th>Category</th>
            <th>Supplier</th>
            <th>Price</th>
            <th>Cost</th>
            <th></th>
            {canWrite && <th></th>}
          </tr>
        </thead>
        <tbody>
          {products.map((p) => (
            <Fragment key={p.id}>
              <tr>
                <td>{p.sku}</td>
                <td>{p.barcode ?? "—"}</td>
                <td>{p.name}</td>
                <td>{p.category?.name ?? "—"}</td>
                <td>{p.supplier?.name ?? "—"}</td>
                <td>{formatCurrency(p.price)}</td>
                <td>{formatCurrency(p.cost)}</td>
                <td>
                  <button className="secondary" onClick={() => setExpandedId(expandedId === p.id ? null : p.id)}>
                    {expandedId === p.id ? "Hide Images" : `Images (${p.images.length})`}
                  </button>
                </td>
                {canWrite && (
                  <td>
                    <button className="danger" onClick={() => remove(p.id)}>Delete</button>
                  </td>
                )}
              </tr>
              {expandedId === p.id && (
                <tr>
                  <td colSpan={canWrite ? 9 : 8}>
                    <ImageManager product={p} onChange={load} />
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
      )}

      {scanning && (
        <BarcodeScanner
          onDetect={(code) => setForm((f) => ({ ...f, barcode: code }))}
          onClose={() => setScanning(false)}
        />
      )}
    </div>
  );
}
