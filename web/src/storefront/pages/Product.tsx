import { FormEvent, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api/client";
import { useCart } from "../context/CartContext";
import { formatCurrency } from "../../lib/currency";
import { Skeleton, SkeletonText } from "../../lib/skeleton";
import { useToast } from "../../lib/toast";
import { ProductImage } from "../../lib/ProductImage";

interface Review { id: string; customerName: string; rating: number; comment?: string | null; createdAt: string }
interface ProductImageRecord { id: string; url: string }
interface ProductDetail {
  id: string;
  name: string;
  description?: string | null;
  price: string;
  category?: { id: string; name: string } | null;
  images: ProductImageRecord[];
  reviews: Review[];
  averageRating: number | null;
  stockStatus: "In Stock" | "Low Stock" | "Out of Stock";
}

const badgeClass = (status: string) => (status === "In Stock" ? "in" : status === "Low Stock" ? "low" : "out");

export default function Product() {
  const { id } = useParams<{ id: string }>();
  const { addItem } = useCart();
  const toast = useToast();
  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [activeImage, setActiveImage] = useState<string | null>(null);
  const [added, setAdded] = useState(false);
  const [reviewForm, setReviewForm] = useState({ customerName: "", rating: 5, comment: "" });
  const [reviewError, setReviewError] = useState("");

  const load = () => {
    if (!id) return;
    api.get(`/products/${id}`).then((res) => {
      setProduct(res.data);
      setActiveImage(res.data.images[0]?.url ?? null);
    });
  };

  useEffect(load, [id]);

  if (!product) {
    return (
      <div className="fade-in">
        <Skeleton height="1em" width="40%" />
        <div className="product-detail" style={{ marginTop: "var(--space-4)" }}>
          <Skeleton height="400px" />
          <div>
            <Skeleton height="2em" width="70%" />
            <div style={{ marginTop: "var(--space-3)" }}>
              <Skeleton height="1.5em" width="30%" />
            </div>
            <div style={{ marginTop: "var(--space-3)" }}>
              <SkeletonText lines={4} />
            </div>
          </div>
        </div>
      </div>
    );
  }

  const onAddToCart = () => {
    addItem({ productId: product.id, name: product.name, price: Number(product.price), imageUrl: activeImage });
    setAdded(true);
    toast.success("Added to cart");
    setTimeout(() => setAdded(false), 1500);
  };

  const submitReview = async (e: FormEvent) => {
    e.preventDefault();
    setReviewError("");
    try {
      await api.post(`/products/${product.id}/reviews`, reviewForm);
      setReviewForm({ customerName: "", rating: 5, comment: "" });
      // Not calling load() here - a newly-submitted review is PENDING and won't be in the
      // (APPROVED-only) response anyway, so a refetch would just look like nothing happened.
      toast.success("Thanks! Your review is awaiting approval before it appears here.");
    } catch (err: any) {
      const message = err.response?.data?.error ?? "Failed to submit review";
      setReviewError(message);
      toast.error(message);
    }
  };

  return (
    <div className="fade-in">
      <p className="breadcrumb">
        <Link to="/">Shop</Link>
        {product.category && (
          <>
            {" / "}
            <Link to={`/category/${product.category.id}`}>{product.category.name}</Link>
          </>
        )}
        {" / "}
        {product.name}
      </p>

      <div className="product-detail">
        <div>
          <ProductImage className="main" src={activeImage} alt={product.name} />
          {product.images.length > 1 && (
            <div className="thumbs">
              {product.images.map((img) => (
                <img key={img.id} src={img.url} alt="" onClick={() => setActiveImage(img.url)} />
              ))}
            </div>
          )}
        </div>

        <div>
          <h1>{product.name}</h1>
          <span className={`badge ${badgeClass(product.stockStatus)}`}>{product.stockStatus}</span>
          <p className="price">{formatCurrency(product.price)}</p>
          {product.description && <p>{product.description}</p>}
          {product.averageRating != null && (
            <p className="stars">{"★".repeat(Math.round(product.averageRating))}{"☆".repeat(5 - Math.round(product.averageRating))} ({product.reviews.length})</p>
          )}
          <button disabled={product.stockStatus === "Out of Stock"} onClick={onAddToCart}>
            {added ? "Added!" : "Add to Cart"}
          </button>
        </div>
      </div>

      <div className="card" style={{ marginTop: "var(--space-8)" }}>
        <h2>Reviews</h2>
        {product.reviews.map((r) => (
          <div className="review" key={r.id}>
            <strong>{r.customerName}</strong> <span className="stars">{"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)}</span>
            {r.comment && <p>{r.comment}</p>}
          </div>
        ))}
        {product.reviews.length === 0 && <p>No reviews yet — be the first.</p>}

        <h3>Write a review</h3>
        <p style={{ fontSize: "0.85rem", color: "#666" }}>Reviews are moderated and appear after approval.</p>
        <form onSubmit={submitReview}>
          <label>
            Name
            <input value={reviewForm.customerName} onChange={(e) => setReviewForm({ ...reviewForm, customerName: e.target.value })} required />
          </label>
          <label>
            Rating
            <select value={reviewForm.rating} onChange={(e) => setReviewForm({ ...reviewForm, rating: Number(e.target.value) })}>
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>{n} star{n !== 1 ? "s" : ""}</option>
              ))}
            </select>
          </label>
          <label>
            Comment
            <textarea value={reviewForm.comment} onChange={(e) => setReviewForm({ ...reviewForm, comment: e.target.value })} rows={3} />
          </label>
          {reviewError && <p className="error-text">{reviewError}</p>}
          <button type="submit">Submit Review</button>
        </form>
      </div>
    </div>
  );
}
