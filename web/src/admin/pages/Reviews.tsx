import { useEffect, useState } from "react";
import { api } from "../api/client";
import { useToast } from "../../lib/toast";
import { useConfirm } from "../../lib/confirm";
import { SkeletonTable } from "../../lib/skeleton";

type ReviewStatus = "PENDING" | "APPROVED" | "REJECTED";

interface Review {
  id: string;
  rating: number;
  customerName: string;
  comment: string | null;
  status: ReviewStatus;
  createdAt: string;
  product: { id: string; name: string; sku: string };
}

const statusBadgeClass = (status: ReviewStatus) =>
  status === "APPROVED" ? "ok" : status === "REJECTED" ? "out" : "low";

export default function Reviews() {
  const toast = useToast();
  const confirm = useConfirm();
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [filter, setFilter] = useState<ReviewStatus | "">("PENDING");

  const load = () => {
    api.get("/reviews", { params: filter ? { status: filter } : {} }).then((res) => setReviews(res.data));
  };
  useEffect(load, [filter]);

  const setStatus = async (id: string, status: ReviewStatus) => {
    try {
      await api.put(`/reviews/${id}/status`, { status });
      load();
      toast.success(status === "APPROVED" ? "Review approved" : "Review rejected");
    } catch (err: any) {
      toast.error(err.response?.data?.error ?? "Failed to update review");
    }
  };

  const remove = async (id: string) => {
    const ok = await confirm({ message: "Delete this review permanently?", danger: true, confirmLabel: "Delete" });
    if (!ok) return;
    try {
      await api.delete(`/reviews/${id}`);
      load();
      toast.success("Review deleted");
    } catch (err: any) {
      toast.error(err.response?.data?.error ?? "Failed to delete review");
    }
  };

  return (
    <div className="fade-in">
      <h2>Reviews</h2>

      <div className="inline card">
        <label>
          Status{" "}
          <select value={filter} onChange={(e) => setFilter(e.target.value as ReviewStatus | "")}>
            <option value="PENDING">Pending</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
            <option value="">All</option>
          </select>
        </label>
      </div>

      {reviews === null && <SkeletonTable rows={5} cols={6} />}

      {reviews !== null && (
        <table>
          <thead>
            <tr>
              <th>Product</th>
              <th>Customer</th>
              <th>Rating</th>
              <th>Comment</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {reviews.map((r) => (
              <tr key={r.id}>
                <td>{r.product.name} ({r.product.sku})</td>
                <td>{r.customerName}</td>
                <td>{"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)}</td>
                <td>{r.comment ?? "—"}</td>
                <td>
                  <span className={`badge ${statusBadgeClass(r.status)}`}>{r.status}</span>
                </td>
                <td>
                  {r.status !== "APPROVED" && (
                    <button className="secondary" onClick={() => setStatus(r.id, "APPROVED")}>Approve</button>
                  )}
                  {r.status !== "REJECTED" && (
                    <button className="secondary" onClick={() => setStatus(r.id, "REJECTED")}>Reject</button>
                  )}
                  <button className="danger" onClick={() => remove(r.id)}>Delete</button>
                </td>
              </tr>
            ))}
            {reviews.length === 0 && (
              <tr>
                <td colSpan={6}>No reviews{filter ? ` with status ${filter}` : ""}</td>
              </tr>
            )}
          </tbody>
        </table>
      )}
    </div>
  );
}
