import { useEffect, useState } from "react";
import { api } from "../api/client";
import { formatCurrency } from "../../lib/currency";
import { SkeletonCard } from "../../lib/skeleton";

interface Summary {
  totalSalesToday: number;
  transactionCountToday: number;
  paymentBreakdown: Record<string, number>;
  topProducts: { product?: { name: string }; quantitySold: number }[];
  lowStockAlerts: { product: { name: string }; location: { name: string }; quantity: number }[];
  expiringBatches: { product: { name: string }; lotNumber: string; expiryDate: string | null }[];
  pendingOnlineOrders: number;
}

export default function Dashboard() {
  const [summary, setSummary] = useState<Summary | null>(null);

  useEffect(() => {
    api.get("/dashboard/summary").then((res) => setSummary(res.data));
  }, []);

  return (
    <div className="fade-in">
      <h2>Dashboard</h2>
      <div className="grid">
        {!summary && (
          <>
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </>
        )}
        {summary && (
          <>
            <div className="card">
              <div className="stat-label">Sales Today</div>
              <div className="stat">{formatCurrency(summary.totalSalesToday)}</div>
            </div>
            <div className="card">
              <div className="stat-label">Transactions Today</div>
              <div className="stat">{summary.transactionCountToday}</div>
            </div>
            <div className="card">
              <div className="stat-label">Low Stock Items</div>
              <div className="stat">{summary.lowStockAlerts.length}</div>
            </div>
            <div className="card">
              <div className="stat-label">Expiring Soon</div>
              <div className="stat">{summary.expiringBatches.length}</div>
            </div>
            <div className="card">
              <div className="stat-label">Pending Online Orders</div>
              <div className="stat">{summary.pendingOnlineOrders}</div>
            </div>
          </>
        )}
      </div>

      {summary && (
      <>
      <div className="grid">
        <div className="card">
          <h3>Payment Method Breakdown</h3>
          <table>
            <tbody>
              {Object.entries(summary.paymentBreakdown).map(([method, amount]) => (
                <tr key={method}>
                  <td>{method}</td>
                  <td>{formatCurrency(amount)}</td>
                </tr>
              ))}
              {Object.keys(summary.paymentBreakdown).length === 0 && (
                <tr>
                  <td colSpan={2}>No sales yet today</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="card">
          <h3>Top Products Today</h3>
          <table>
            <tbody>
              {summary.topProducts.map((tp, idx) => (
                <tr key={idx}>
                  <td>{tp.product?.name ?? "Unknown"}</td>
                  <td>{tp.quantitySold} sold</td>
                </tr>
              ))}
              {summary.topProducts.length === 0 && (
                <tr>
                  <td colSpan={2}>No sales yet today</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card" style={{ marginTop: "var(--space-4)" }}>
        <h3>Low Stock Alerts</h3>
        <table>
          <thead>
            <tr>
              <th>Product</th>
              <th>Location</th>
              <th>Quantity</th>
            </tr>
          </thead>
          <tbody>
            {summary.lowStockAlerts.map((s, idx) => (
              <tr key={idx}>
                <td>{s.product.name}</td>
                <td>{s.location.name}</td>
                <td>
                  <span className="badge low">{s.quantity}</span>
                </td>
              </tr>
            ))}
            {summary.lowStockAlerts.length === 0 && (
              <tr>
                <td colSpan={3}>All stock levels healthy</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      </>
      )}
    </div>
  );
}
