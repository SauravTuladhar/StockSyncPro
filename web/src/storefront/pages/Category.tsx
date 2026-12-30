import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Tag, PackageSearch } from "lucide-react";
import { api } from "../api/client";
import { formatCurrency } from "../../lib/currency";
import { SkeletonCard } from "../../lib/skeleton";
import { ProductImage } from "../../lib/ProductImage";

interface CategoryNode { id: string; name: string; children: CategoryNode[] }
interface Product {
  id: string;
  name: string;
  price: string;
  primaryImage: string | null;
  stockStatus: "In Stock" | "Low Stock" | "Out of Stock";
}

const findCategory = (nodes: CategoryNode[], id: string): CategoryNode | null => {
  for (const node of nodes) {
    if (node.id === id) return node;
    const found = findCategory(node.children, id);
    if (found) return found;
  }
  return null;
};

const badgeClass = (status: string) => (status === "In Stock" ? "in" : status === "Low Stock" ? "low" : "out");

export default function Category() {
  const { id } = useParams<{ id: string }>();
  const [tree, setTree] = useState<CategoryNode[] | null>(null);
  const [products, setProducts] = useState<Product[] | null>(null);

  useEffect(() => {
    api.get("/categories").then((res) => setTree(res.data));
  }, []);

  useEffect(() => {
    if (!id) return;
    api.get("/products", { params: { categoryId: id, pageSize: 48 } }).then((res) => setProducts(res.data.products));
  }, [id]);

  const current = id && tree ? findCategory(tree, id) : null;

  return (
    <div className="fade-in">
      <p className="breadcrumb">
        <Link to="/">Shop</Link> / {current?.name ?? "Category"}
      </p>
      <h1>{current?.name ?? "Category"}</h1>

      {current && current.children.length > 0 && (
        <div className="category-grid" style={{ marginBottom: "var(--space-6)" }}>
          {current.children.map((c) => (
            <Link key={c.id} to={`/category/${c.id}`} className="category-card">
              <Tag size={15} /> {c.name}
            </Link>
          ))}
        </div>
      )}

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
            No products in this category yet.
          </div>
        )}
      </div>
    </div>
  );
}
