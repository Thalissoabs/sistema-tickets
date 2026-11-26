import { Link, NavLink, Outlet, useLocation, Navigate } from "react-router-dom";
import type { ReactNode } from "react";
import { useAuth } from "../auth/AuthContext";
import { useBranding } from "../branding/BrandingContext";
import { t } from "../i18n";
import { initials } from "../lib/format";
import type { Role } from "../types";
import { roleLabel } from "./Badges";
import { BrandMark } from "./BrandMark";
import { LanguageSwitcher } from "./LanguageSwitcher";

export function AppShell() {
  const { user, signOut } = useAuth();
  const { branding } = useBranding();
  if (!user) return null;

  return (
    <div className="app">
      <a className="skip-link" href="#main">
        {t("nav.skip")}
      </a>
      <header className="header">
        <div className="header__inner">
          <Link to="/" className="brand">
            <BrandMark />
            <span className="brand__text">
              <strong>{branding.companyName}</strong>
              <small>{t("app.tagline")}</small>
            </span>
          </Link>

          <nav className="nav" aria-label={t("nav.main")}>
            {user.role === "ADMIN" ? (
              <>
                <NavLink to="/admin/users" className="nav__link">
                  {t("nav.users")}
                </NavLink>
                <NavLink to="/admin/settings" className="nav__link">
                  {t("nav.settings")}
                </NavLink>
                <NavLink to="/admin/email" className="nav__link">
                  {t("nav.email")}
                </NavLink>
              </>
            ) : null}
            {user.role !== "REQUESTER" ? (
              <NavLink to="/dashboard" className="nav__link">
                {t("nav.dashboard")}
              </NavLink>
            ) : null}
            <NavLink to="/tickets" className="nav__link">
              {t("nav.tickets")}
            </NavLink>
            <NavLink
              to="/account/security"
              className={
                user.role === "ADMIN" && !user.mfaEnabled
                  ? "nav__link nav__link--warning"
                  : "nav__link"
              }
            >
              {t("nav.security")}
            </NavLink>
            <NavLink to="/tickets/new" className="button button--primary button--small">
              {t("nav.newTicket")}
            </NavLink>
          </nav>

          <LanguageSwitcher />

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
          <span>{branding.companyName}</span>
          <span>{t("app.footer")}</span>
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

export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="page-center" role="status" aria-live="polite">
        <span className="spinner" aria-hidden="true" />
        <p>{t("common.loading")}</p>
      </div>
    );
  }

  if (!user) return <Navigate to="/login" replace />;
  if (!roles.includes(user.role)) return <Navigate to="/" replace />;

  return <>{children}</>;
}
