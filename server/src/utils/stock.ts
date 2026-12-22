export type StockStatus = "Out of Stock" | "Low Stock" | "In Stock";

export const computeStockStatus = (quantity: number, minStock: number): StockStatus => {
  if (quantity <= 0) return "Out of Stock";
  if (quantity <= minStock) return "Low Stock";
  return "In Stock";
};

export const generateOrderNumber = () =>
  `ORD-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

// Alphanumeric + hyphens only, since eSewa rejects transaction_uuid values with other characters.
export const generateTransactionUuid = () =>
  `TXN-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
