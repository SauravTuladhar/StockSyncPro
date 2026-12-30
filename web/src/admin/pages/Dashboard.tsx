import { useEffect, useState } from "react";
import { Wallet, Receipt, AlertTriangle, Clock, ClipboardList, LucideIcon } from "lucide-react";
import { api } from "../api/client";
import { formatCurrency } from "../../lib/currency";
import { SkeletonCard } from "../../lib/skeleton";

type Tone = "primary" | "success" | "danger" | "warning" | "accent";

function StatCard({
  label,
  value,
  icon: Icon,
  tone,
  urgent,
}: {
  label: string;
  value: string | number;
  icon: LucideIcon;
  tone: Tone;
  urgent?: boolean;
}) {
  return (
    <div className={`card stat-card tone-${tone}${urgent ? " urgent" : ""}`}>
      <div className="stat-icon">
        <Icon size={18} />
      </div>
      <div>
        <div className="stat-label">{label}</div>
        <div className="stat">{value}</div>
      </div>
    </div>
  );
}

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
            <StatCard label="Sales Today" value={formatCurrency(summary.totalSalesToday)} icon={Wallet} tone="success" />
            <StatCard label="Transactions Today" value={summary.transactionCountToday} icon={Receipt} tone="primary" />
            <StatCard
              label="Low Stock Items"
              value={summary.lowStockAlerts.length}
              icon={AlertTriangle}
              tone="danger"
              urgent={summary.lowStockAlerts.length > 0}
            />
            <StatCard
              label="Expiring Soon"
              value={summary.expiringBatches.length}
              icon={Clock}
              tone="warning"
              urgent={summary.expiringBatches.length > 0}
            />
            <StatCard
              label="Pending Online Orders"
              value={summary.pendingOnlineOrders}
              icon={ClipboardList}
              tone="accent"
              urgent={summary.pendingOnlineOrders > 0}
            />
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
