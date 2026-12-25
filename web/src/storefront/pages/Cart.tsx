import { Link, useNavigate } from "react-router-dom";
import { useCart } from "../context/CartContext";
import { formatCurrency } from "../../lib/currency";

export default function Cart() {
  const { items, updateQuantity, removeItem, subtotal } = useCart();
  const navigate = useNavigate();

  if (items.length === 0) {
    return (
      <div>
        <h1>Your Cart</h1>
        <p>Your cart is empty. <Link to="/">Continue shopping</Link>.</p>
      </div>
    );
  }

  return (
    <div>
      <h1>Your Cart</h1>
      <div className="card">
        {items.map((item) => (
          <div className="cart-row" key={item.productId}>
            <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)" }}>
              <img src={item.imageUrl ?? "https://placehold.co/60x60?text=No+Image"} alt="" style={{ width: 50, height: 50, objectFit: "cover", borderRadius: 6 }} />
              <div>
                <div>{item.name}</div>
                <small>{formatCurrency(item.price)} each</small>
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)" }}>
              <input
                type="number"
                min={1}
                value={item.quantity}
                onChange={(e) => updateQuantity(item.productId, Number(e.target.value))}
              />
              <strong>{formatCurrency(item.price * item.quantity)}</strong>
              <button className="danger" onClick={() => removeItem(item.productId)}>Remove</button>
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
