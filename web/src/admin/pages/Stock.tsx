import { FormEvent, useEffect, useState } from "react";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../../lib/toast";
import { SkeletonTable } from "../../lib/skeleton";

interface Location { id: string; name: string }
interface ProductVariant { id: string; sku: string; size?: string | null; color?: string | null; isActive: boolean }
interface Product { id: string; name: string; sku: string; minStock: number; variants: ProductVariant[] }
interface StockRow { id: string; quantity: number; product: Product; variant?: ProductVariant | null; location: Location }

const variantLabel = (v: ProductVariant) => v.sku + (v.size || v.color ? ` (${[v.size, v.color].filter(Boolean).join(" ")})` : "");

export default function Stock() {
  const { user } = useAuth();
  const canWrite = user?.role === "ADMIN" || user?.role === "MANAGER";
  const [stock, setStock] = useState<StockRow[] | null>(null);
  const [locations, setLocations] = useState<Location[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [locationFilter, setLocationFilter] = useState("");
  const [lowOnly, setLowOnly] = useState(false);
  const [adjust, setAdjust] = useState({ productId: "", variantId: "", locationId: "", quantity: "", reason: "" });
  const [error, setError] = useState("");
  const toast = useToast();

  const load = () => {
    const params: Record<string, string> = {};
    if (locationFilter) params.locationId = locationFilter;
    if (lowOnly) params.lowStock = "true";
    api.get("/stock", { params }).then((res) => setStock(res.data));
  };

  useEffect(load, [locationFilter, lowOnly]);
  useEffect(() => {
    api.get("/locations").then((res) => setLocations(res.data));
    api.get("/products").then((res) => setProducts(res.data));
  }, []);

  const onAdjust = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await api.post("/stock/adjust", {
        productId: adjust.productId,
        variantId: adjust.variantId || undefined,
        locationId: adjust.locationId,
        type: "ADJUSTMENT",
        quantity: Number(adjust.quantity),
        reason: adjust.reason || undefined,
      });
      setAdjust({ productId: "", variantId: "", locationId: "", quantity: "", reason: "" });
      toast.success("Stock adjusted");
      load();
    } catch (err: any) {
      const message = err.response?.data?.error ?? "Adjustment failed";
      setError(message);
      toast.error(message);
    }
  };

  return (
    <div className="fade-in">
      <h2>Stock</h2>

      <div className="inline">
        <select value={locationFilter} onChange={(e) => setLocationFilter(e.target.value)}>
          <option value="">All locations</option>
          {locations.map((l) => (
            <option key={l.id} value={l.id}>{l.name}</option>
          ))}
        </select>
        <label>
          <input type="checkbox" checked={lowOnly} onChange={(e) => setLowOnly(e.target.checked)} /> Low stock only
        </label>
      </div>

      {canWrite && (
        <form className="inline card" onSubmit={onAdjust}>
          <select
            value={adjust.productId}
            onChange={(e) => setAdjust({ ...adjust, productId: e.target.value, variantId: "" })}
            required
          >
            <option value="">Product…</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>
            ))}
          </select>
          {(() => {
            const selectedProduct = products.find((p) => p.id === adjust.productId);
            const activeVariants = selectedProduct?.variants.filter((v) => v.isActive) ?? [];
            if (activeVariants.length === 0) return null;
            return (
              <select value={adjust.variantId} onChange={(e) => setAdjust({ ...adjust, variantId: e.target.value })} required>
                <option value="">Variant…</option>
                {activeVariants.map((v) => (
                  <option key={v.id} value={v.id}>{variantLabel(v)}</option>
                ))}
              </select>
            );
          })()}
          <select value={adjust.locationId} onChange={(e) => setAdjust({ ...adjust, locationId: e.target.value })} required>
            <option value="">Location…</option>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>{l.name}</option>
            ))}
          </select>
          <input
            placeholder="± quantity"
            type="number"
            value={adjust.quantity}
            onChange={(e) => setAdjust({ ...adjust, quantity: e.target.value })}
            required
            style={{ width: 110 }}
          />
          <input placeholder="Reason (optional)" value={adjust.reason} onChange={(e) => setAdjust({ ...adjust, reason: e.target.value })} />
          <button type="submit">Apply Adjustment</button>
        </form>
      )}
      {error && <p className="error-text">{error}</p>}

      {stock === null ? (
        <SkeletonTable rows={5} cols={6} />
      ) : (
        <table>
          <thead>
            <tr>
              <th>Product</th>
              <th>SKU</th>
              <th>Variant</th>
              <th>Location</th>
              <th>Quantity</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {stock.map((s) => {
              const low = s.quantity <= (s.product.minStock ?? 0);
              return (
                <tr key={s.id}>
                  <td>{s.product.name}</td>
                  <td>{s.product.sku}</td>
                  <td>{s.variant ? variantLabel(s.variant) : "—"}</td>
                  <td>{s.location.name}</td>
                  <td>{s.quantity}</td>
                  <td>
                    <span className={`badge ${low ? "low" : "ok"}`}>{low ? "Low Stock" : "In Stock"}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
