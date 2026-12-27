import { Route, Routes } from "react-router-dom";
import AdminApp from "./admin/App";
import StorefrontApp from "./storefront/App";
import { ToastProvider } from "./lib/toast";
import { ConfirmProvider } from "./lib/confirm";

export default function App() {
  return (
    <ToastProvider>
      <ConfirmProvider>
        <Routes>
          <Route path="/admin/*" element={<AdminApp />} />
          <Route path="/*" element={<StorefrontApp />} />
        </Routes>
      </ConfirmProvider>
    </ToastProvider>
  );
}
