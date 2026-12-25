import { useEffect, useState } from "react";
import { api } from "../api/client";

interface ProfitLoss {
  revenue: number;
  costOfGoodsSold: number;
  grossProfit: number;
  totalExpenses: number;
  expensesByCategory: Record<string, number>;
  netProfit: number;
}

interface StockValuation {
  byProduct: { productName: string; locationName: string; quantity: number; costValue: number; retailValue: number }[];
  totalCostValue: number;
  totalRetailValue: number;
}

export default function Reports() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [pl, setPl] = useState<ProfitLoss | null>(null);
  const [valuation, setValuation] = useState<StockValuation | null>(null);

  const loadPl = () => {
    api.get("/reports/profit-loss", { params: { from: from || undefined, to: to || undefined } }).then((res) => setPl(res.data));
  };

  useEffect(() => {
    loadPl();
    api.get("/reports/stock-valuation").then((res) => setValuation(res.data));
  }, []);

  return (
    <div>
      <h2>Reports</h2>

      <div className="card">
        <h3>Profit &amp; Loss</h3>
        <div className="inline">
          <label>From <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label>To <input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
          <button type="button" onClick={loadPl}>Run</button>
        </div>
        {pl && (
          <table>
            <tbody>
              <tr><td>Revenue</td><td>${pl.revenue.toFixed(2)}</td></tr>
              <tr><td>Cost of Goods Sold</td><td>${pl.costOfGoodsSold.toFixed(2)}</td></tr>
              <tr><td><strong>Gross Profit</strong></td><td><strong>${pl.grossProfit.toFixed(2)}</strong></td></tr>
              <tr><td>Total Expenses</td><td>${pl.totalExpenses.toFixed(2)}</td></tr>
              <tr><td><strong>Net Profit</strong></td><td><strong>${pl.netProfit.toFixed(2)}</strong></td></tr>
            </tbody>
          </table>
        )}
        {pl && Object.keys(pl.expensesByCategory).length > 0 && (
          <>
            <h4>Expenses by Category</h4>
            <table>
              <tbody>
                {Object.entries(pl.expensesByCategory).map(([cat, amt]) => (
                  <tr key={cat}><td>{cat}</td><td>${amt.toFixed(2)}</td></tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>

      <div className="card" style={{ marginTop: "var(--space-4)" }}>
        <h3>Stock Valuation</h3>
        {!valuation && <div className="empty-state">Loading…</div>}
        {valuation && (
          <>
            <p>
              Total cost value: <strong>${valuation.totalCostValue.toFixed(2)}</strong> · Total retail value:{" "}
              <strong>${valuation.totalRetailValue.toFixed(2)}</strong>
            </p>
            {valuation.byProduct.length === 0 ? (
              <div className="empty-state">No stock valuation data available.</div>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Location</th>
                    <th>Qty</th>
                    <th>Cost Value</th>
                    <th>Retail Value</th>
                  </tr>
                </thead>
                <tbody>
                  {valuation.byProduct.map((row, idx) => (
                    <tr key={idx}>
                      <td>{row.productName}</td>
                      <td>{row.locationName}</td>
                      <td>{row.quantity}</td>
                      <td>${row.costValue.toFixed(2)}</td>
                      <td>${row.retailValue.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </>
        )}
      </div>
    </div>
  );
}
