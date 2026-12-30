import { Link, useNavigate } from "react-router-dom";
import { ShoppingBag } from "lucide-react";
import { useCart } from "../context/CartContext";
import { formatCurrency } from "../../lib/currency";
import { useConfirm } from "../../lib/confirm";
import { ProductImage } from "../../lib/ProductImage";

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
        <div className="empty-state">
          <ShoppingBag size={32} />
          Your cart is empty.
          <Link to="/">Continue shopping</Link>
        </div>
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
              <ProductImage className="cart-thumb" src={item.imageUrl} alt="" />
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
