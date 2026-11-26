import { Link } from "react-router-dom";
import { t } from "../i18n/en";

export function NotFoundPage() {
  return (
    <main className="page-center stack">
      <h1>{t("common.notFound")}</h1>
      <Link to="/" className="button button--primary">
        {t("common.goHome")}
      </Link>
    </main>
  );
}
