import { FormEvent, useEffect, useState } from "react";
import { Camera, ShoppingCart } from "lucide-react";
import { api } from "../api/client";
import BarcodeScanner from "../components/BarcodeScanner";
import { formatCurrency } from "../../lib/currency";
import { useToast } from "../../lib/toast";
import { useConfirm } from "../../lib/confirm";

interface Location { id: string; name: string }
interface ProductVariant { id: string; sku: string; barcode?: string | null; size?: string | null; color?: string | null; priceOverride?: string | null; isActive: boolean }
interface Product { id: string; name: string; sku: string; barcode?: string | null; price: string; variants: ProductVariant[] }
interface CartLine { product: Product; variant?: ProductVariant; quantity: number }
interface SaleItem { id: string; quantity: number; unitPrice: string; product: Product }

const variantLabel = (v: ProductVariant) => [v.size, v.color].filter(Boolean).join(" ") || v.sku;
const lineLabel = (c: CartLine) => (c.variant ? `${c.product.name} (${variantLabel(c.variant)})` : c.product.name);
const linePrice = (c: CartLine) => Number(c.variant?.priceOverride ?? c.product.price);
const lineKey = (c: CartLine) => `${c.product.id}:${c.variant?.id ?? ""}`;
interface Sale {
  id: string;
  total: string;
  paymentMethod: string;
  status: string;
  createdAt: string;
  items: SaleItem[];
}

export default function Pos() {
  const toast = useToast();
  const confirm = useConfirm();
  const [locations, setLocations] = useState<Location[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [locationId, setLocationId] = useState("");
  const [barcodeInput, setBarcodeInput] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [catalogVariant, setCatalogVariant] = useState<Record<string, string>>({});
  const [discount, setDiscount] = useState("0");
  const [tax, setTax] = useState("0");
  const [paymentMethod, setPaymentMethod] = useState("CASH");
  const [error, setError] = useState("");
  const [lastReceipt, setLastReceipt] = useState<Sale | null>(null);
  const [sales, setSales] = useState<Sale[]>([]);
  const [scanning, setScanning] = useState(false);

  useEffect(() => {
    api.get("/locations").then((res) => {
      setLocations(res.data);
      if (res.data[0]) setLocationId(res.data[0].id);
    });
    api.get("/products").then((res) => setProducts(res.data));
    loadSales();
  }, []);

  const loadSales = () => api.get("/sales").then((res) => setSales(res.data));

  // Tries a product-level barcode/sku match first, then falls back to scanning every
  // product's variants - a variant can carry its own distinct barcode/sku.
  const findMatch = (term: string): { product: Product; variant?: ProductVariant } | undefined => {
    const trimmed = term.trim();
    const lower = trimmed.toLowerCase();
    for (const p of products) {
      if (p.barcode === trimmed || p.sku.toLowerCase() === lower || p.name.toLowerCase().includes(lower)) {
        return { product: p };
      }
      const variant = p.variants.find((v) => v.barcode === trimmed || v.sku.toLowerCase() === lower);
      if (variant) return { product: p, variant };
    }
    return undefined;
  };

  const addBySearch = (e: FormEvent) => {
    e.preventDefault();
    const term = barcodeInput.trim();
    if (!term) return;
    const match = findMatch(term);
    if (!match) {
      setError(`No product matches "${barcodeInput}"`);
      return;
    }
    addToCart(match.product, match.variant);
    setBarcodeInput("");
    setError("");
  };

  const addByScan = (code: string) => {
    const trimmed = code.trim();
    const match = findMatch(trimmed);
    if (!match) {
      setError(`No product matches barcode "${trimmed}"`);
      return;
    }
    addToCart(match.product, match.variant);
    setError("");
  };

  const addToCart = (product: Product, variant?: ProductVariant) => {
    setCart((prev) => {
      const key = `${product.id}:${variant?.id ?? ""}`;
      const existing = prev.find((c) => lineKey(c) === key);
      if (existing) {
        return prev.map((c) => (lineKey(c) === key ? { ...c, quantity: c.quantity + 1 } : c));
      }
      return [...prev, { product, variant, quantity: 1 }];
    });
  };

  const updateQty = (key: string, quantity: number) => {
    if (quantity <= 0) {
      setCart((prev) => prev.filter((c) => lineKey(c) !== key));
    } else {
      setCart((prev) => prev.map((c) => (lineKey(c) === key ? { ...c, quantity } : c)));
    }
  };

  const subtotal = cart.reduce((sum, c) => sum + linePrice(c) * c.quantity, 0);
  const total = Math.max(0, subtotal - Number(discount || 0) + Number(tax || 0));

  const checkout = async () => {
    setError("");
    try {
      const { data } = await api.post("/sales", {
        locationId,
        paymentMethod,
        discount: Number(discount || 0),
        tax: Number(tax || 0),
        items: cart.map((c) => ({ productId: c.product.id, variantId: c.variant?.id, quantity: c.quantity })),
      });
      setLastReceipt(data);
      setCart([]);
      setDiscount("0");
      setTax("0");
      loadSales();
      toast.success("Sale completed");
    } catch (err: any) {
      const message = err.response?.data?.error ?? "Checkout failed";
      setError(message);
      toast.error(message);
    }
  };

  const returnSale = async (id: string) => {
    const ok = await confirm({ message: "Return this entire sale?", danger: true, confirmLabel: "Return" });
    if (!ok) return;
    await api.post(`/sales/${id}/return`);
    loadSales();
  };

  return (
    <div className="fade-in">
      <h2>Point of Sale</h2>
      <div className="pos-grid">
        <div>
          <div className="inline card">
            <select value={locationId} onChange={(e) => setLocationId(e.target.value)}>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>{l.name}</option>
              ))}
            </select>
            <form className="inline" onSubmit={addBySearch} style={{ margin: 0 }}>
              <input placeholder="Scan barcode or search name/SKU" value={barcodeInput} onChange={(e) => setBarcodeInput(e.target.value)} autoFocus />
              <button type="submit">Add</button>
            </form>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                // Refetch so a product barcoded moments ago in another tab is scannable
                // immediately, instead of waiting for the catalog loaded at mount.
                api.get("/products").then((res) => setProducts(res.data));
                setScanning(true);
              }}
            >
              <Camera size={15} /> Scan
            </button>
          </div>

          <div className="card" style={{ marginTop: "var(--space-4)" }}>
            <h3>Catalog</h3>
            <table>
              <tbody>
                {products.map((p) => {
                  const activeVariants = p.variants.filter((v) => v.isActive);
                  return (
                    <tr key={p.id}>
                      <td>{p.name}</td>
                      <td>{p.sku}</td>
                      <td>{formatCurrency(p.price)}</td>
                      <td>
                        {activeVariants.length === 0 ? (
                          <button className="secondary" onClick={() => addToCart(p)}>Add</button>
                        ) : (
                          <span style={{ display: "flex", gap: "0.25rem" }}>
                            <select
                              value={catalogVariant[p.id] ?? ""}
                              onChange={(e) => setCatalogVariant((prev) => ({ ...prev, [p.id]: e.target.value }))}
                            >
                              <option value="">Variant…</option>
                              {activeVariants.map((v) => (
                                <option key={v.id} value={v.id}>{variantLabel(v)}</option>
                              ))}
                            </select>
                            <button
                              className="secondary"
                              disabled={!catalogVariant[p.id]}
                              onClick={() => {
                                const variant = activeVariants.find((v) => v.id === catalogVariant[p.id]);
                                if (variant) addToCart(p, variant);
                              }}
                            >
                              Add
                            </button>
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div>
          <div className="card">
            <h3>Cart</h3>
            <ul className="pos-cart" style={{ listStyle: "none", padding: 0 }}>
              {cart.map((c) => (
                <li key={lineKey(c)}>
                  <span>{lineLabel(c)}</span>
                  <span>
                    <input
                      type="number"
                      value={c.quantity}
                      onChange={(e) => updateQty(lineKey(c), Number(e.target.value))}
                      style={{ width: 50 }}
                    />
                    {" × "}{formatCurrency(linePrice(c))}
                  </span>
                </li>
              ))}
              {cart.length === 0 && (
                <li style={{ display: "flex", alignItems: "center", gap: "0.5rem", color: "var(--color-text-muted)" }}>
                  <ShoppingCart size={16} /> Cart is empty
                </li>
              )}
            </ul>

            <div className="inline" style={{ marginTop: "var(--space-2)" }}>
              <label>Discount <input type="number" value={discount} onChange={(e) => setDiscount(e.target.value)} style={{ width: 80 }} /></label>
              <label>Tax <input type="number" value={tax} onChange={(e) => setTax(e.target.value)} style={{ width: 80 }} /></label>
            </div>
            <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} style={{ marginTop: "var(--space-2)", width: "100%" }}>
              <option value="CASH">Cash</option>
              <option value="CARD">Card</option>
              <option value="MOBILE">Mobile</option>
              <option value="CREDIT">Credit</option>
            </select>

            <p style={{ fontWeight: 700, fontSize: "1.1rem" }}>Total: {formatCurrency(total)}</p>
            {error && <p className="error-text">{error}</p>}
            <button type="button" style={{ width: "100%" }} disabled={cart.length === 0 || !locationId} onClick={checkout}>
              Charge {formatCurrency(total)}
            </button>
          </div>

          {lastReceipt && (
            <div className="card" style={{ marginTop: "var(--space-4)" }}>
              <h3>Receipt</h3>
              <p>Sale #{lastReceipt.id.slice(0, 8)} — {lastReceipt.paymentMethod}</p>
              <ul>
                {lastReceipt.items.map((i) => (
                  <li key={i.id}>{i.product.name} × {i.quantity} = {formatCurrency(Number(i.unitPrice) * i.quantity)}</li>
                ))}
              </ul>
              <p style={{ fontWeight: 700 }}>Total: {formatCurrency(lastReceipt.total)}</p>
            </div>
          )}
        </div>
      </div>

      <div className="card" style={{ marginTop: "var(--space-6)" }}>
        <h3>Recent Sales</h3>
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Items</th>
              <th>Total</th>
              <th>Payment</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {sales.map((s) => (
              <tr key={s.id}>
                <td>{new Date(s.createdAt).toLocaleString()}</td>
                <td>{s.items.length}</td>
                <td>{formatCurrency(s.total)}</td>
                <td>{s.paymentMethod}</td>
                <td>{s.status}</td>
                <td>
                  {s.status === "COMPLETED" && (
                    <button className="secondary" onClick={() => returnSale(s.id)}>Return</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {scanning && (
        <BarcodeScanner
          continuous
          onDetect={addByScan}
          onClose={() => setScanning(false)}
        />
      )}
    </div>
  );
}
