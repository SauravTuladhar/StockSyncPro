import { useEffect, useState } from "react";
import { NavLink, Route, Routes, Navigate, useLocation } from "react-router-dom";
import "./admin.css";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { ProtectedRoute } from "./routes/ProtectedRoute";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Products from "./pages/Products";
import Categories from "./pages/Categories";
import Stock from "./pages/Stock";
import Suppliers from "./pages/Suppliers";
import Pos from "./pages/Pos";
import Expenses from "./pages/Expenses";
import Reports from "./pages/Reports";
import Users from "./pages/Users";
import Orders from "./pages/Orders";
import Coupons from "./pages/Coupons";
import Reviews from "./pages/Reviews";

function Shell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Close the off-canvas sidebar on every navigation (mobile/tablet only - the
  // className has no effect on desktop where the sidebar is always visible).
  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  if (!user) return <div className="admin-app">{children}</div>;

  const links = [
    { to: "/admin", label: "Dashboard", roles: ["ADMIN", "MANAGER", "CASHIER", "WEBSITE_MANAGER"] },
    { to: "/admin/pos", label: "POS", roles: ["ADMIN", "MANAGER", "CASHIER"] },
    { to: "/admin/products", label: "Products", roles: ["ADMIN", "MANAGER", "CASHIER", "WEBSITE_MANAGER"] },
    { to: "/admin/categories", label: "Categories", roles: ["ADMIN", "MANAGER"] },
    { to: "/admin/stock", label: "Stock", roles: ["ADMIN", "MANAGER"] },
    { to: "/admin/orders", label: "Online Orders", roles: ["ADMIN", "MANAGER"] },
    { to: "/admin/coupons", label: "Coupons", roles: ["ADMIN", "MANAGER"] },
    { to: "/admin/reviews", label: "Reviews", roles: ["ADMIN", "MANAGER"] },
    { to: "/admin/suppliers", label: "Suppliers", roles: ["ADMIN", "MANAGER"] },
    { to: "/admin/expenses", label: "Expenses", roles: ["ADMIN", "MANAGER"] },
    { to: "/admin/reports", label: "Reports", roles: ["ADMIN", "MANAGER"] },
    { to: "/admin/users", label: "Users", roles: ["ADMIN"] },
  ];

  return (
    <div className="admin-app">
      <div className="layout">
        <button
          type="button"
          className="sidebar-toggle"
          aria-label={sidebarOpen ? "Close menu" : "Open menu"}
          aria-expanded={sidebarOpen}
          onClick={() => setSidebarOpen((v) => !v)}
        >
          <span />
          <span />
          <span />
        </button>
        {sidebarOpen && <div className="sidebar-backdrop" onClick={() => setSidebarOpen(false)} />}
        <aside className={`sidebar${sidebarOpen ? " open" : ""}`}>
          <h1>StockSync Pro</h1>
          <nav>
            {links
              .filter((l) => l.roles.includes(user.role))
              .map((l) => (
                <NavLink key={l.to} to={l.to} end={l.to === "/admin"}>
                  {l.label}
                </NavLink>
              ))}
          </nav>
          <div className="user-info">
            {user.name} ({user.role})
            <br />
            <button onClick={logout}>Log out</button>
          </div>
        </aside>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}

function AppRoutes() {
  return (
    <Shell>
      <Routes>
        <Route path="login" element={<Login />} />

        <Route element={<ProtectedRoute />}>
          <Route index element={<Dashboard />} />
          <Route path="products" element={<Products />} />
        </Route>

        <Route element={<ProtectedRoute allow={["ADMIN", "MANAGER", "CASHIER"]} />}>
          <Route path="pos" element={<Pos />} />
        </Route>

        <Route element={<ProtectedRoute allow={["ADMIN", "MANAGER"]} />}>
          <Route path="categories" element={<Categories />} />
          <Route path="stock" element={<Stock />} />
          <Route path="orders" element={<Orders />} />
          <Route path="coupons" element={<Coupons />} />
          <Route path="reviews" element={<Reviews />} />
          <Route path="suppliers" element={<Suppliers />} />
          <Route path="expenses" element={<Expenses />} />
          <Route path="reports" element={<Reports />} />
        </Route>

        <Route element={<ProtectedRoute allow={["ADMIN"]} />}>
          <Route path="users" element={<Users />} />
        </Route>

        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
    </Shell>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppRoutes />
    </AuthProvider>
  );
}
