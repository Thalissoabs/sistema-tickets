import { Link, NavLink, Outlet, useLocation, Navigate } from "react-router-dom";
import type { ReactNode } from "react";
import { useAuth } from "../auth/AuthContext";
import { t } from "../i18n/en";
import { initials } from "../lib/format";
import { roleLabel } from "./Badges";

export function AppShell() {
  const { user, signOut } = useAuth();
  if (!user) return null;

  return (
    <div className="app">
      <a className="skip-link" href="#main">
        {t("nav.skip")}
      </a>
      <header className="header">
        <div className="header__inner">
          <Link to="/" className="brand" aria-label={t("app.name")}>
            <span className="brand__mark" aria-hidden="true">
              ST
            </span>
            <span className="brand__text">
              <strong>{t("app.name")}</strong>
              <small>{t("app.tagline")}</small>
            </span>
          </Link>

          <nav className="nav" aria-label="Main">
            <NavLink to="/" end className="nav__link">
              {t("nav.tickets")}
            </NavLink>
            <NavLink to="/tickets/new" className="button button--primary button--small">
              {t("nav.newTicket")}
            </NavLink>
          </nav>

          <div className="user">
            <span className="avatar" aria-hidden="true">
              {initials(user.name)}
            </span>
            <span className="user__meta">
              <strong>{user.name}</strong>
              <small>{roleLabel(user.role)}</small>
            </span>
            <button type="button" className="button button--ghost button--small" onClick={() => void signOut()}>
              {t("nav.logout")}
            </button>
          </div>
        </div>
      </header>

      <main id="main" className="container">
        <Outlet />
      </main>

      <footer className="footer">
        <div className="container footer__inner">
          <span>{t("app.name")}</span>
          <span>Helpdesk demo · Cork, Ireland</span>
        </div>
      </footer>
    </div>
  );
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="page-center" role="status" aria-live="polite">
        <span className="spinner" aria-hidden="true" />
        <p>{t("common.loading")}</p>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  return <>{children}</>;
}
