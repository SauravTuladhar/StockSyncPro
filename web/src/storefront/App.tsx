import { FormEvent, useState } from "react";
import { Link, Route, Routes, useNavigate } from "react-router-dom";
import "./storefront.css";
import { CartProvider, useCart } from "./context/CartContext";
import Home from "./pages/Home";
import Category from "./pages/Category";
import Product from "./pages/Product";
import Cart from "./pages/Cart";
import Checkout from "./pages/Checkout";
import Confirmation from "./pages/Confirmation";

function Header() {
  const { count } = useCart();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");

  const onSearch = (e: FormEvent) => {
    e.preventDefault();
    navigate(`/?search=${encodeURIComponent(search)}`);
  };

  return (
    <header className="site">
      <Link to="/" className="brand">StockSync Pro Store</Link>
      <form onSubmit={onSearch}>
        <input type="search" placeholder="Search products…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </form>
      <Link to="/cart" className="cart-link">🛒 Cart ({count})</Link>
    </header>
  );
}

function AppRoutes() {
  return (
    <div className="storefront-app">
      <Header />
      <main className="page">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/category/:id" element={<Category />} />
          <Route path="/product/:id" element={<Product />} />
          <Route path="/cart" element={<Cart />} />
          <Route path="/checkout" element={<Checkout />} />
          <Route path="/order/:id" element={<Confirmation />} />
        </Routes>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <CartProvider>
      <AppRoutes />
    </CartProvider>
  );
}
