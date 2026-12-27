import { createContext, useContext, useState, ReactNode } from "react";
import { customerApi } from "../api/customerClient";

export interface CustomerUser {
  id: string;
  name: string;
  email: string;
  phone: string | null;
}

interface CustomerAuthContextValue {
  customer: CustomerUser | null;
  login: (email: string, password: string) => Promise<void>;
  register: (data: { name: string; email: string; password: string; phone?: string }) => Promise<void>;
  logout: () => void;
}

const CustomerAuthContext = createContext<CustomerAuthContextValue | undefined>(undefined);

export function CustomerAuthProvider({ children }: { children: ReactNode }) {
  const [customer, setCustomer] = useState<CustomerUser | null>(() => {
    try {
      const stored = localStorage.getItem("customer");
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  });

  const persist = (token: string, customer: CustomerUser) => {
    localStorage.setItem("customer_token", token);
    localStorage.setItem("customer", JSON.stringify(customer));
    setCustomer(customer);
  };

  const login = async (email: string, password: string) => {
    const { data } = await customerApi.post("/login", { email, password });
    persist(data.token, data.customer);
  };

  const register = async (payload: { name: string; email: string; password: string; phone?: string }) => {
    const { data } = await customerApi.post("/register", payload);
    persist(data.token, data.customer);
  };

  const logout = () => {
    localStorage.removeItem("customer_token");
    localStorage.removeItem("customer");
    setCustomer(null);
  };

  return (
    <CustomerAuthContext.Provider value={{ customer, login, register, logout }}>
      {children}
    </CustomerAuthContext.Provider>
  );
}

export function useCustomerAuth() {
  const ctx = useContext(CustomerAuthContext);
  if (!ctx) throw new Error("useCustomerAuth must be used within CustomerAuthProvider");
  return ctx;
}
