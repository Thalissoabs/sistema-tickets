import { Navigate, Route, Routes } from "react-router-dom";
import { AppShell, RequireAuth, RequireRole } from "./components/Layout";
import { AdminEmailPage } from "./pages/AdminEmailPage";
import { AdminSettingsPage } from "./pages/AdminSettingsPage";
import { AdminUsersPage } from "./pages/AdminUsersPage";
import { ConfirmEmailPage } from "./pages/ConfirmEmailPage";
import { DashboardPage } from "./pages/DashboardPage";
import { ForgotPasswordPage } from "./pages/ForgotPasswordPage";
import { LoginPage } from "./pages/LoginPage";
import { ResetPasswordPage } from "./pages/ResetPasswordPage";
import { SecurityPage } from "./pages/SecurityPage";
import { NewTicketPage } from "./pages/NewTicketPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { TicketDetailPage } from "./pages/TicketDetailPage";
import { TicketListPage } from "./pages/TicketListPage";
import { useAuth } from "./auth/AuthContext";
import { useI18n } from "./i18n";

function LoginRoute() {
  const { user, loading } = useAuth();
  if (loading) return null;
  return user ? <Navigate to="/" replace /> : <LoginPage />;
}

export function App() {
  const { locale } = useI18n();

  return (
    <div className="app-root" data-locale={locale}>
      <Routes>
      <Route path="/login" element={<LoginRoute />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/confirm-email" element={<ConfirmEmailPage />} />
      <Route
        element={
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        }
      >
        <Route index element={<TicketListPage />} />
        <Route path="tickets" element={<TicketListPage />} />
        <Route
          path="dashboard"
          element={
            <RequireRole roles={["ADMIN", "AGENT"]}>
              <DashboardPage />
            </RequireRole>
          }
        />
        <Route path="tickets/new" element={<NewTicketPage />} />
        <Route path="tickets/:id" element={<TicketDetailPage />} />
        <Route path="account/security" element={<SecurityPage />} />
        <Route
          path="admin/users"
          element={
            <RequireRole roles={["ADMIN"]}>
              <AdminUsersPage />
            </RequireRole>
          }
        />
        <Route
          path="admin/settings"
          element={
            <RequireRole roles={["ADMIN"]}>
              <AdminSettingsPage />
            </RequireRole>
          }
        />
        <Route
          path="admin/email"
          element={
            <RequireRole roles={["ADMIN"]}>
              <AdminEmailPage />
            </RequireRole>
          }
        />
      </Route>
      <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </div>
  );
}
