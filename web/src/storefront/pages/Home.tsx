import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Tag, PackageSearch } from "lucide-react";
import { api } from "../api/client";
import { formatCurrency } from "../../lib/currency";
import { SkeletonCard } from "../../lib/skeleton";
import { ProductImage } from "../../lib/ProductImage";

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
  const [categories, setCategories] = useState<Category[] | null>(null);
  const [products, setProducts] = useState<Product[] | null>(null);

  useEffect(() => {
    api.get("/categories").then((res) => setCategories(res.data));
  }, []);

  useEffect(() => {
    api.get("/products", { params: { pageSize: 24, search: search || undefined } }).then((res) => setProducts(res.data.products));
  }, [search]);

  return (
    <div className="fade-in">
      <h1>Shop</h1>

      {search && <p>Search results for "{search}"</p>}

      {!search && categories === null && (
        <>
          <h2>Categories</h2>
          <div className="category-grid" style={{ marginBottom: "var(--space-8)" }}>
            {Array.from({ length: 6 }).map((_, i) => (
              <SkeletonCard key={i} />
            ))}
          </div>
        </>
      )}

      {!search && categories !== null && categories.length > 0 && (
        <>
          <h2>Categories</h2>
          <div className="category-grid" style={{ marginBottom: "var(--space-8)" }}>
            {categories.map((c) => (
              <Link key={c.id} to={`/category/${c.id}`} className="category-card">
                <Tag size={15} /> {c.name}
              </Link>
            ))}
          </div>
        </>
      )}

      <h2>All Products</h2>
      <div className="product-grid">
        {products === null &&
          Array.from({ length: 8 }).map((_, i) => <SkeletonCard key={i} />)}
        {products !== null &&
          products.map((p) => (
            <Link key={p.id} to={`/product/${p.id}`} className="product-card">
              <ProductImage src={p.primaryImage} alt={p.name} />
              <div className="body">
                <p className="name">{p.name}</p>
                <p className="price">{formatCurrency(p.price)}</p>
                <span className={`badge ${badgeClass(p.stockStatus)}`}>{p.stockStatus}</span>
              </div>
            </Link>
          ))}
        {products !== null && products.length === 0 && (
          <div className="empty-state">
            <PackageSearch size={32} />
            No products yet.
          </div>
        )}
      </div>
    </div>
  );
}
