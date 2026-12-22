import { Route, Routes } from "react-router-dom";
import AdminApp from "./admin/App";
import StorefrontApp from "./storefront/App";

export default function App() {
  return (
    <Routes>
      <Route path="/admin/*" element={<AdminApp />} />
      <Route path="/*" element={<StorefrontApp />} />
    </Routes>
  );
}
