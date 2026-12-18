import React from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { useAuth } from "./lib/auth.jsx";
import Layout from "./components/Layout.jsx";
import { Spinner } from "./components/ui.jsx";
import { KycForm } from "./components/Account.jsx";
import Landing from "./pages/Landing.jsx";
import { Login, Register, homeFor } from "./pages/Auth.jsx";
import Dashboard from "./pages/borrower/Dashboard.jsx";
import Apply from "./pages/borrower/Apply.jsx";
import Score from "./pages/borrower/Score.jsx";
import Portfolio from "./pages/lender/Portfolio.jsx";
import Market from "./pages/Market.jsx";
import Admin, { AdminBorrower } from "./pages/admin/Admin.jsx";

/** Logged-in pages for the given roles. Borrowers and lenders must finish KYC first. */
function Protected({ roles, children }) {
  const { user, ready } = useAuth();
  const location = useLocation();
  if (!ready) return <Spinner />;
  const adminArea = roles.includes("admin");
  if (!user) return <Navigate to={adminArea ? "/admin/login" : "/login"} replace state={{ from: location.pathname }} />;
  if (!roles.includes(user.role)) return <Navigate to={homeFor(user)} replace />;
  return <Layout>{user.role !== "admin" && !user.kycVerified ? <KycForm /> : children}</Layout>;
}

function PublicOnly({ children }) {
  const { user, ready } = useAuth();
  if (!ready) return <Spinner />;
  return user ? <Navigate to={homeFor(user)} replace /> : children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<PublicOnly><Landing /></PublicOnly>} />
      <Route path="/login" element={<PublicOnly><Login /></PublicOnly>} />
      <Route path="/register" element={<PublicOnly><Register /></PublicOnly>} />
      <Route path="/admin/login" element={<PublicOnly><Login admin /></PublicOnly>} />

      <Route path="/app/credit" element={<Protected roles={["borrower"]}><Dashboard /></Protected>} />
      <Route path="/app/apply" element={<Protected roles={["borrower"]}><Apply /></Protected>} />
      <Route path="/app/score" element={<Protected roles={["borrower"]}><Score /></Protected>} />
      <Route path="/app/portfolio" element={<Protected roles={["lender"]}><Portfolio /></Protected>} />
      <Route path="/app/market" element={<Protected roles={["borrower", "lender"]}><Market /></Protected>} />

      <Route path="/admin" element={<Protected roles={["admin"]}><Admin /></Protected>} />
      <Route path="/admin/market" element={<Protected roles={["admin"]}><Market /></Protected>} />
      <Route path="/admin/borrowers/:id" element={<Protected roles={["admin"]}><AdminBorrower /></Protected>} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
