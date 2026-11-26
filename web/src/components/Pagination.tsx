import { t } from "../i18n/en";
import type { PaginationMeta } from "../types";

export function Pagination({
  meta,
  onPage,
}: {
  meta: PaginationMeta;
  onPage: (page: number) => void;
}) {
  return (
    <nav className="pagination" aria-label="Pagination">
      <button
        type="button"
        className="button button--ghost"
        onClick={() => onPage(meta.page - 1)}
        disabled={meta.page <= 1}
      >
        {t("tickets.previous")}
      </button>
      <span className="pagination__status">{t("tickets.page", { page: meta.page, total: meta.totalPages })}</span>
      <button
        type="button"
        className="button button--ghost"
        onClick={() => onPage(meta.page + 1)}
        disabled={meta.page >= meta.totalPages}
      >
        {t("tickets.next")}
      </button>
    </nav>
  );
}
