// Shared currency formatting for StockSyncPro (Nepal, NPR).
export function formatCurrency(amount: number | string): string {
  return `NPR ${Number(amount).toFixed(2)}`;
}
