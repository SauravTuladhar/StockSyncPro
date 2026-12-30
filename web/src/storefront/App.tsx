import { FormEvent, useState } from "react";
import { Link, Route, Routes, useNavigate } from "react-router-dom";
import { ShoppingCart, User } from "lucide-react";
import "./storefront.css";
import { CartProvider, useCart } from "./context/CartContext";
import { CustomerAuthProvider, useCustomerAuth } from "./context/CustomerAuthContext";
import Home from "./pages/Home";
import Category from "./pages/Category";
import Product from "./pages/Product";
import Cart from "./pages/Cart";
import Checkout from "./pages/Checkout";
import Confirmation from "./pages/Confirmation";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import Account from "./pages/Account";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";

function Header() {
  const { count } = useCart();
  const { customer } = useCustomerAuth();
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
      <Link to="/account" className="cart-link">
        <User size={16} /> {customer ? customer.name.split(" ")[0] : "Log In"}
      </Link>
      <Link to="/cart" className="cart-link">
        <ShoppingCart size={16} /> Cart ({count})
      </Link>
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
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/account" element={<Account />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
        </Routes>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <CustomerAuthProvider>
      <CartProvider>
        <AppRoutes />
      </CartProvider>
    </CustomerAuthProvider>
  );
}
