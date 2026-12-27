import { Link, useNavigate } from "react-router-dom";
import { useCart } from "../context/CartContext";
import { formatCurrency } from "../../lib/currency";
import { useConfirm } from "../../lib/confirm";

export default function Cart() {
  const { items, updateQuantity, removeItem, subtotal } = useCart();
  const navigate = useNavigate();
  const confirm = useConfirm();

  const onRemove = async (productId: string, variantId?: string | null) => {
    const ok = await confirm({ message: "Remove this item from your cart?", danger: true, confirmLabel: "Remove" });
    if (!ok) return;
    removeItem(productId, variantId);
  };

  if (items.length === 0) {
    return (
      <div className="fade-in">
        <h1>Your Cart</h1>
        <p>Your cart is empty. <Link to="/">Continue shopping</Link>.</p>
      </div>
    );
  }

  return (
    <div className="fade-in">
      <h1>Your Cart</h1>
      <div className="card">
        {items.map((item) => (
          <div className="cart-row" key={`${item.productId}:${item.variantId ?? ""}`}>
            <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)" }}>
              <img src={item.imageUrl ?? "https://placehold.co/60x60?text=No+Image"} alt="" style={{ width: 50, height: 50, objectFit: "cover", borderRadius: 6 }} />
              <div>
                <div>{item.name}{item.variantLabel ? ` (${item.variantLabel})` : ""}</div>
                <small>{formatCurrency(item.price)} each</small>
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)" }}>
              <input
                type="number"
                min={1}
                value={item.quantity}
                onChange={(e) => updateQuantity(item.productId, item.variantId, Number(e.target.value))}
              />
              <strong>{formatCurrency(item.price * item.quantity)}</strong>
              <button className="danger" onClick={() => onRemove(item.productId, item.variantId)}>Remove</button>
            </div>
          </div>
        ))}
        <p style={{ textAlign: "right", fontSize: "1.1rem", marginTop: "var(--space-4)" }}>
          Subtotal: <strong>{formatCurrency(subtotal)}</strong>
        </p>
        <div style={{ textAlign: "right" }}>
          <button onClick={() => navigate("/checkout")}>Proceed to Checkout</button>
        </div>
      </div>
    </div>
  );
}
