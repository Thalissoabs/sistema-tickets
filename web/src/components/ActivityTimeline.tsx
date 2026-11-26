import { t } from "../i18n/en";
import type { TranslationKey } from "../i18n/en";
import type { Activity } from "../types";
import { formatRelative } from "../lib/format";

function describe(activity: Activity): string {
  const key = `activity.${activity.action}` as TranslationKey;
  return t(key, {
    actor: activity.actor.name,
    from: activity.fromValue ?? "-",
    to: activity.toValue ?? "-",
  });
}

export function ActivityTimeline({ activities }: { activities: Activity[] }) {
  if (activities.length === 0) {
    return <p className="muted">{t("activity.empty")}</p>;
  }

  return (
    <ol className="timeline">
      {activities.map((activity) => (
        <li key={activity.id} className="timeline__item">
          <span className={`timeline__dot timeline__dot--${activity.action.toLowerCase()}`} />
          <div>
            <p className="timeline__text">{describe(activity)}</p>
            <time className="timeline__time" dateTime={activity.createdAt}>
              {formatRelative(activity.createdAt)}
            </time>
          </div>
        </li>
      ))}
    </ol>
  );
}
