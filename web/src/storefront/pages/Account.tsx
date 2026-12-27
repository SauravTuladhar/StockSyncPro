import { FormEvent, useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { customerApi } from "../api/customerClient";
import { useCustomerAuth } from "../context/CustomerAuthContext";
import { formatCurrency } from "../../lib/currency";
import { useToast } from "../../lib/toast";
import { useConfirm } from "../../lib/confirm";
import { SkeletonCard, SkeletonTable } from "../../lib/skeleton";

interface Address {
  id: string;
  label: string | null;
  fullName: string;
  phone: string | null;
  address: string;
  isDefault: boolean;
}

interface OrderItem {
  id: string;
  quantity: number;
  unitPrice: string;
  product: { name: string };
}

interface Order {
  id: string;
  orderNumber: string;
  total: string;
  status: string;
  paymentStatus: string;
  createdAt: string;
  items: OrderItem[];
}

export default function Account() {
  const { customer, logout } = useCustomerAuth();
  const toast = useToast();
  const confirm = useConfirm();

  const [addresses, setAddresses] = useState<Address[] | null>(null);
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [newAddress, setNewAddress] = useState({ label: "", fullName: "", phone: "", address: "", isDefault: false });
  const [showAddressForm, setShowAddressForm] = useState(false);

  // Swallow errors here (unlike the mutating actions below, which do surface them via
  // toast): a logout right after this effect starts can let one of these resolve with a
  // 401 for the token that just got cleared, right as the page redirects away. That's a
  // harmless race, not something the user needs to see as an error.
  const loadAddresses = () => customerApi.get("/me/addresses").then((res) => setAddresses(res.data)).catch(() => {});
  const loadOrders = () => customerApi.get("/me/orders").then((res) => setOrders(res.data)).catch(() => {});

  useEffect(() => {
    if (!customer) return;
    loadAddresses();
    loadOrders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customer?.id]);

  if (!customer) return <Navigate to="/login?next=/account" replace />;

  const onAddAddress = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await customerApi.post("/me/addresses", newAddress);
      toast.success("Address saved");
      setNewAddress({ label: "", fullName: "", phone: "", address: "", isDefault: false });
      setShowAddressForm(false);
      loadAddresses();
    } catch (err: any) {
      toast.error(err.response?.data?.error ?? "Could not save address");
    }
  };

  const removeAddress = async (id: string) => {
    const ok = await confirm({ message: "Remove this address?", danger: true, confirmLabel: "Remove" });
    if (!ok) return;
    try {
      await customerApi.delete(`/me/addresses/${id}`);
      toast.success("Address removed");
      loadAddresses();
    } catch (err: any) {
      toast.error(err.response?.data?.error ?? "Could not remove address");
    }
  };

  return (
    <div className="fade-in">
      <h1>My Account</h1>

      <div className="card">
        <h3>{customer.name}</h3>
        <p>{customer.email}{customer.phone ? ` · ${customer.phone}` : ""}</p>
        <button type="button" className="secondary" onClick={logout}>
          Log out
        </button>
      </div>

      <div className="card">
        <h3>Saved Addresses</h3>
        {addresses === null && <SkeletonCard />}
        {addresses !== null && addresses.length === 0 && <p className="empty-state">No saved addresses yet.</p>}
        {addresses?.map((a) => (
          <div key={a.id} className="cart-row">
            <div>
              <strong>{a.label || "Address"}{a.isDefault ? " (default)" : ""}</strong>
              <br />
              {a.fullName}{a.phone ? ` · ${a.phone}` : ""}
              <br />
              {a.address}
            </div>
            <button type="button" className="danger" onClick={() => removeAddress(a.id)}>
              Remove
            </button>
          </div>
        ))}

        {showAddressForm ? (
          <form onSubmit={onAddAddress} style={{ marginTop: "1rem" }}>
            <label>
              Label (optional)
              <input value={newAddress.label} onChange={(e) => setNewAddress({ ...newAddress, label: e.target.value })} placeholder="Home, Work…" />
            </label>
            <label>
              Full Name
              <input value={newAddress.fullName} onChange={(e) => setNewAddress({ ...newAddress, fullName: e.target.value })} required />
            </label>
            <label>
              Phone (optional)
              <input value={newAddress.phone} onChange={(e) => setNewAddress({ ...newAddress, phone: e.target.value })} />
            </label>
            <label>
              Address
              <textarea rows={2} value={newAddress.address} onChange={(e) => setNewAddress({ ...newAddress, address: e.target.value })} required />
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <input
                type="checkbox"
                style={{ width: "auto" }}
                checked={newAddress.isDefault}
                onChange={(e) => setNewAddress({ ...newAddress, isDefault: e.target.checked })}
              />
              Set as default
            </label>
            <div style={{ display: "flex", gap: "0.5rem" }}>
              <button type="submit">Save Address</button>
              <button type="button" className="secondary" onClick={() => setShowAddressForm(false)}>
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <button type="button" className="secondary" onClick={() => setShowAddressForm(true)} style={{ marginTop: "1rem" }}>
            Add Address
          </button>
        )}
      </div>

      <div className="card">
        <h3>Order History</h3>
        {orders === null && <SkeletonTable rows={3} cols={3} />}
        {orders !== null && orders.length === 0 && (
          <p className="empty-state">
            No orders yet. <Link to="/">Start shopping</Link>.
          </p>
        )}
        {orders?.map((o) => (
          <div key={o.id} className="cart-row">
            <div>
              <strong>{o.orderNumber}</strong> — {new Date(o.createdAt).toLocaleDateString()}
              <br />
              {o.items.length} item{o.items.length === 1 ? "" : "s"} · {o.status} · payment {o.paymentStatus}
            </div>
            <span>{formatCurrency(o.total)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
