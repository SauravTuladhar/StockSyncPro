import { FormEvent, useEffect, useRef, useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import { customerApi } from "../api/customerClient";
import { useCart } from "../context/CartContext";
import { useCustomerAuth } from "../context/CustomerAuthContext";
import { formatCurrency } from "../../lib/currency";
import { useToast } from "../../lib/toast";

type PaymentMethod = "COD" | "ESEWA" | "BANK_TRANSFER";

interface SavedAddress {
  id: string;
  label: string | null;
  fullName: string;
  phone: string | null;
  address: string;
  isDefault: boolean;
}

export default function Checkout() {
  const { items, subtotal } = useCart();
  const { customer } = useCustomerAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const [form, setForm] = useState({ customerName: "", email: "", phone: "", shippingAddress: "" });
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("COD");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [esewaForm, setEsewaForm] = useState<{ formUrl: string; fields: Record<string, string> } | null>(null);
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string>("");
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discountAmount: number } | null>(null);
  const [couponError, setCouponError] = useState("");
  const [couponChecking, setCouponChecking] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  const discount = appliedCoupon?.discountAmount ?? 0;
  const total = subtotal - discount;

  // Logged-in shoppers get their details pre-filled (and a saved-address picker below),
  // but a guest still gets the exact same blank form it always has - an account is an
  // optional convenience here, never a requirement to check out.
  useEffect(() => {
    if (!customer) return;
    setForm((f) => ({ ...f, customerName: customer.name, email: customer.email, phone: customer.phone ?? "" }));
    customerApi.get("/me/addresses").then((res) => {
      setSavedAddresses(res.data);
      const def = res.data.find((a: SavedAddress) => a.isDefault) ?? res.data[0];
      if (def) {
        setSelectedAddressId(def.id);
        setForm((f) => ({ ...f, shippingAddress: def.address }));
      }
    });
  }, [customer]);

  useEffect(() => {
    if (params.get("error") === "payment_failed") {
      const message = "Payment was not completed. Your order was cancelled and stock was released — please try again.";
      setError(message);
      toast.error(message);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  useEffect(() => {
    if (esewaForm && formRef.current) formRef.current.submit();
  }, [esewaForm]);

  if (items.length === 0 && !esewaForm) return <Navigate to="/cart" replace />;

  const applyCoupon = async () => {
    if (!couponInput.trim()) return;
    setCouponError("");
    setCouponChecking(true);
    try {
      const { data } = await api.post("/coupons/validate", { code: couponInput.trim(), subtotal });
      setAppliedCoupon({ code: data.code, discountAmount: data.discountAmount });
      toast.success(`Coupon ${data.code} applied`);
    } catch (err: any) {
      setAppliedCoupon(null);
      setCouponError(err.response?.data?.error ?? "Invalid coupon code");
    } finally {
      setCouponChecking(false);
    }
  };

  const removeCoupon = () => {
    setAppliedCoupon(null);
    setCouponInput("");
    setCouponError("");
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const { data } = await api.post("/orders", {
        ...form,
        paymentMethod,
        couponCode: appliedCoupon?.code,
        items: items.map((i) => ({ productId: i.productId, variantId: i.variantId ?? undefined, quantity: i.quantity })),
      });

      if (paymentMethod === "ESEWA" && data.esewaPayment) {
        // Don't clear the cart yet - payment isn't confirmed until eSewa redirects back.
        // If it fails, the order is auto-cancelled server-side and the user lands back here with their cart intact.
        setEsewaForm(data.esewaPayment); // triggers the hidden auto-submit form below, leaving this page for eSewa
        return;
      }

      navigate(`/order/${data.order.id}?email=${encodeURIComponent(form.email)}`);
    } catch (err: any) {
      const message = err.response?.data?.error ?? "Checkout failed";
      setError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

  if (esewaForm) {
    return (
      <div className="fade-in">
        <h1>Redirecting to eSewa…</h1>
        <p>Please wait while we take you to eSewa to complete your payment.</p>
        <form ref={formRef} action={esewaForm.formUrl} method="POST" style={{ display: "none" }}>
          {Object.entries(esewaForm.fields).map(([key, value]) => (
            <input key={key} type="hidden" name={key} value={value} />
          ))}
        </form>
      </div>
    );
  }

  return (
    <div className="fade-in">
      <h1>Checkout</h1>
      <div className="product-detail">
        <form className="card" onSubmit={onSubmit}>
          <label>
            Full Name
            <input value={form.customerName} onChange={(e) => setForm({ ...form, customerName: e.target.value })} required />
          </label>
          <label>
            Email
            <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
          </label>
          <label>
            Phone
            <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </label>
          {savedAddresses.length > 0 && (
            <label>
              Use a saved address
              <select
                value={selectedAddressId}
                onChange={(e) => {
                  setSelectedAddressId(e.target.value);
                  const addr = savedAddresses.find((a) => a.id === e.target.value);
                  if (addr) setForm({ ...form, shippingAddress: addr.address });
                }}
              >
                {savedAddresses.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label || "Address"} — {a.address.slice(0, 40)}
                    {a.address.length > 40 ? "…" : ""}
                  </option>
                ))}
                <option value="">Enter a different address</option>
              </select>
            </label>
          )}
          <label>
            Shipping Address
            <textarea rows={3} value={form.shippingAddress} onChange={(e) => setForm({ ...form, shippingAddress: e.target.value })} required />
          </label>
          <label>
            Payment Method
            <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}>
              <option value="COD">Cash on Delivery</option>
              <option value="ESEWA">eSewa</option>
              <option value="BANK_TRANSFER">Bank Transfer</option>
            </select>
          </label>
          {error && <p className="error-text">{error}</p>}
          <button type="submit" disabled={submitting}>
            {submitting ? "Placing order…" : `Place Order — ${formatCurrency(total)}`}
          </button>
        </form>

        <div className="card">
          <h3>Order Summary</h3>
          {items.map((i) => (
            <div key={`${i.productId}:${i.variantId ?? ""}`} style={{ display: "flex", justifyContent: "space-between", padding: "0.3rem 0" }}>
              <span>{i.name}{i.variantLabel ? ` (${i.variantLabel})` : ""} × {i.quantity}</span>
              <span>{formatCurrency(i.price * i.quantity)}</span>
            </div>
          ))}

          {appliedCoupon ? (
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "0.5rem 0" }}>
              <span>
                Coupon <strong>{appliedCoupon.code}</strong> applied{" "}
                <button type="button" className="secondary" onClick={removeCoupon}>Remove</button>
              </span>
            </div>
          ) : (
            <div style={{ display: "flex", gap: "0.5rem", padding: "0.5rem 0" }}>
              <input
                placeholder="Coupon code"
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value)}
              />
              <button type="button" className="secondary" disabled={couponChecking || !couponInput.trim()} onClick={applyCoupon}>
                {couponChecking ? "Checking…" : "Apply"}
              </button>
            </div>
          )}
          {couponError && <p className="error-text">{couponError}</p>}

          <p style={{ display: "flex", justifyContent: "space-between" }}>
            <span>Subtotal</span>
            <span>{formatCurrency(subtotal)}</span>
          </p>
          {discount > 0 && (
            <p style={{ display: "flex", justifyContent: "space-between" }}>
              <span>Discount</span>
              <span>−{formatCurrency(discount)}</span>
            </p>
          )}
          <p style={{ textAlign: "right", fontWeight: 700 }}>Total: {formatCurrency(total)}</p>
        </div>
      </div>
    </div>
  );
}
