import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import { formatCurrency } from "../../lib/currency";

interface Category { id: string; name: string; children: Category[] }
interface Product {
  id: string;
  name: string;
  price: string;
  primaryImage: string | null;
  stockStatus: "In Stock" | "Low Stock" | "Out of Stock";
}

const badgeClass = (status: string) => (status === "In Stock" ? "in" : status === "Low Stock" ? "low" : "out");

export default function Home() {
  const [params] = useSearchParams();
  const search = params.get("search") ?? "";
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);

  useEffect(() => {
    api.get("/categories").then((res) => setCategories(res.data));
  }, []);

  useEffect(() => {
    api.get("/products", { params: { pageSize: 24, search: search || undefined } }).then((res) => setProducts(res.data.products));
  }, [search]);

  return (
    <div>
      <h1>Shop</h1>

      {search && <p>Search results for "{search}"</p>}

      {!search && categories.length > 0 && (
        <>
          <h2>Categories</h2>
          <div className="category-grid" style={{ marginBottom: "var(--space-8)" }}>
            {categories.map((c) => (
              <Link key={c.id} to={`/category/${c.id}`} className="category-card">
                {c.name}
              </Link>
            ))}
          </div>
        </>
      )}

      <h2>All Products</h2>
      <div className="product-grid">
        {products.map((p) => (
          <Link key={p.id} to={`/product/${p.id}`} className="product-card">
            <img src={p.primaryImage ?? "https://placehold.co/300x300?text=No+Image"} alt={p.name} />
            <div className="body">
              <p className="name">{p.name}</p>
              <p className="price">{formatCurrency(p.price)}</p>
              <span className={`badge ${badgeClass(p.stockStatus)}`}>{p.stockStatus}</span>
            </div>
          </Link>
        ))}
        {products.length === 0 && <p>No products yet.</p>}
      </div>
    </div>
  );
}
