import { useEffect, useState } from "react";
import { api } from "../api/client";
import { formatCurrency } from "../../lib/currency";
import { useToast } from "../../lib/toast";

interface Product { id: string; name: string }
interface OrderItem { id: string; quantity: number; unitPrice: string; product: Product }
interface Order {
  id: string;
  orderNumber: string;
  customerName: string;
  email: string;
  phone?: string | null;
  shippingAddress: string;
  subtotal: string;
  discountAmount: string;
  couponId: string | null;
  total: string;
  paymentMethod: "COD" | "ESEWA" | "BANK_TRANSFER";
  paymentStatus: "PENDING" | "PAID" | "FAILED";
  status: "PENDING" | "FULFILLED" | "CANCELLED";
  createdAt: string;
  items: OrderItem[];
}

export default function Orders() {
  const toast = useToast();
  const [orders, setOrders] = useState<Order[]>([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [error, setError] = useState("");

  const load = () => {
    api.get("/orders", { params: statusFilter ? { status: statusFilter } : undefined }).then((res) => setOrders(res.data));
  };
  useEffect(load, [statusFilter]);

  const updateStatus = async (id: string, status: "FULFILLED" | "CANCELLED") => {
    setError("");
    try {
      await api.put(`/orders/${id}/status`, { status });
      load();
      toast.success(status === "FULFILLED" ? "Order marked as fulfilled" : "Order cancelled");
    } catch (err: any) {
      const message = err.response?.data?.error ?? "Failed to update order";
      setError(message);
      toast.error(message);
    }
  };

  const markPaymentReceived = async (id: string) => {
    setError("");
    try {
      await api.put(`/orders/${id}/payment-status`, { paymentStatus: "PAID" });
      load();
      toast.success("Payment marked as received");
    } catch (err: any) {
      const message = err.response?.data?.error ?? "Failed to update payment status";
      setError(message);
      toast.error(message);
    }
  };

  return (
    <div className="fade-in">
      <h2>Online Orders</h2>

      <div className="inline">
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">All statuses</option>
          <option value="PENDING">Pending</option>
          <option value="FULFILLED">Fulfilled</option>
          <option value="CANCELLED">Cancelled</option>
        </select>
      </div>
      {error && <p className="error-text">{error}</p>}

      <table>
        <thead>
          <tr>
            <th>Order #</th>
            <th>Date</th>
            <th>Customer</th>
            <th>Items</th>
            <th>Total</th>
            <th>Payment</th>
            <th>Status</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {orders.map((o) => (
            <tr key={o.id}>
              <td>{o.orderNumber}</td>
              <td>{new Date(o.createdAt).toLocaleString()}</td>
              <td>
                {o.customerName}
                <br />
                <small>{o.email}{o.phone ? ` · ${o.phone}` : ""}</small>
                <br />
                <small>{o.shippingAddress}</small>
              </td>
              <td>
                {o.items.map((i) => (
                  <div key={i.id}>{i.product.name} × {i.quantity}</div>
                ))}
              </td>
              <td>
                {formatCurrency(o.total)}
                {o.couponId && <><br /><small>−{formatCurrency(o.discountAmount)} coupon</small></>}
              </td>
              <td>
                {o.paymentMethod.replace("_", " ")}
                <br />
                <span className={`badge ${o.paymentStatus === "PAID" ? "ok" : o.paymentStatus === "FAILED" ? "low" : ""}`}>
                  {o.paymentStatus}
                </span>
                {o.status === "PENDING" && o.paymentMethod === "BANK_TRANSFER" && o.paymentStatus === "PENDING" && (
                  <>
                    <br />
                    <button className="secondary" onClick={() => markPaymentReceived(o.id)}>Mark Payment Received</button>
                  </>
                )}
              </td>
              <td>{o.status}</td>
              <td>
                {o.status === "PENDING" && (
                  <>
                    <button className="secondary" onClick={() => updateStatus(o.id, "FULFILLED")}>Fulfill</button>{" "}
                    <button className="danger" onClick={() => updateStatus(o.id, "CANCELLED")}>Cancel</button>
                  </>
                )}
              </td>
            </tr>
          ))}
          {orders.length === 0 && (
            <tr>
              <td colSpan={8}>No orders yet</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
