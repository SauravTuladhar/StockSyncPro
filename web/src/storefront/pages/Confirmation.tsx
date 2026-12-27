import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import { useCart } from "../context/CartContext";
import { formatCurrency } from "../../lib/currency";

interface OrderItem { id: string; quantity: number; unitPrice: string; product: { name: string } }
interface Order {
  id: string;
  orderNumber: string;
  transactionUuid: string;
  customerName: string;
  shippingAddress: string;
  subtotal: string;
  discountAmount: string;
  couponId: string | null;
  total: string;
  status: string;
  paymentMethod: "COD" | "ESEWA" | "BANK_TRANSFER";
  paymentStatus: "PENDING" | "PAID" | "FAILED";
  items: OrderItem[];
}

interface BankDetails { bankName: string; bankAccountName: string; bankAccountNumber: string }

export default function Confirmation() {
  const { id } = useParams<{ id: string }>();
  const [params] = useSearchParams();
  const email = params.get("email") ?? "";
  const { clear } = useCart();
  const [order, setOrder] = useState<Order | null>(null);
  const [bankDetails, setBankDetails] = useState<BankDetails | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!id || !email) {
      setError("Missing order id or email");
      return;
    }
    api
      .get(`/orders/${id}`, { params: { email } })
      .then((res) => {
        setOrder(res.data);
        clear(); // order is confirmed to exist server-side - safe to empty the cart now
      })
      .catch(() => setError("Order not found"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, email]);

  useEffect(() => {
    if (order?.paymentMethod === "BANK_TRANSFER" && order.paymentStatus === "PENDING") {
      api.get("/payment-config").then((res) => setBankDetails(res.data));
    }
  }, [order]);

  if (error) {
    return (
      <div>
        <h1>Order Not Found</h1>
        <p>{error}. <Link to="/">Return to shop</Link>.</p>
      </div>
    );
  }

  if (!order) return <p>Loading…</p>;

  return (
    <div className="slide-up">
      <h1>Thank you, {order.customerName}!</h1>
      <div className="card">
        <p>
          Order <strong>{order.orderNumber}</strong> — status: <strong>{order.status}</strong>
        </p>
        <p>
          Payment: {order.paymentMethod.replace("_", " ")} — <strong>{order.paymentStatus}</strong>
        </p>
        <p>Shipping to: {order.shippingAddress}</p>
        {order.items.map((i) => (
          <div key={i.id} style={{ display: "flex", justifyContent: "space-between", padding: "0.3rem 0" }}>
            <span>{i.product.name} × {i.quantity}</span>
            <span>{formatCurrency(Number(i.unitPrice) * i.quantity)}</span>
          </div>
        ))}
        {order.couponId && (
          <>
            <p style={{ display: "flex", justifyContent: "space-between" }}>
              <span>Subtotal</span>
              <span>{formatCurrency(order.subtotal)}</span>
            </p>
            <p style={{ display: "flex", justifyContent: "space-between" }}>
              <span>Discount</span>
              <span>−{formatCurrency(order.discountAmount)}</span>
            </p>
          </>
        )}
        <p style={{ textAlign: "right", fontWeight: 700 }}>Total: {formatCurrency(order.total)}</p>
      </div>

      {order.paymentMethod === "BANK_TRANSFER" && order.paymentStatus === "PENDING" && bankDetails && (
        <div className="card">
          <h3>Complete Your Bank Transfer</h3>
          <p>Please transfer the total above to:</p>
          <p>
            <strong>{bankDetails.bankName}</strong>
            <br />
            Account Name: {bankDetails.bankAccountName}
            <br />
            Account Number: {bankDetails.bankAccountNumber}
          </p>
          <p>
            Use <strong>{order.transactionUuid}</strong> as your transfer reference so we can match your payment.
            We'll confirm it manually and update your order status.
          </p>
        </div>
      )}

      <Link to="/">Continue shopping</Link>
    </div>
  );
}
