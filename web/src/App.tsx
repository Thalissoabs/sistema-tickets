import { Navigate, Route, Routes } from "react-router-dom";
import { AppShell, RequireAuth, RequireRole } from "./components/Layout";
import { AdminEmailPage } from "./pages/AdminEmailPage";
import { AdminSettingsPage } from "./pages/AdminSettingsPage";
import { AdminUsersPage } from "./pages/AdminUsersPage";
import { DashboardPage } from "./pages/DashboardPage";
import { LoginPage } from "./pages/LoginPage";
import { NewTicketPage } from "./pages/NewTicketPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { TicketDetailPage } from "./pages/TicketDetailPage";
import { TicketListPage } from "./pages/TicketListPage";
import { useAuth } from "./auth/AuthContext";

function LoginRoute() {
  const { user, loading } = useAuth();
  if (loading) return null;
  return user ? <Navigate to="/" replace /> : <LoginPage />;
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginRoute />} />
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
  );
}
