import type { PortalLocale } from '@/lib/portal/copy';
import type { ActivityItem } from '@/lib/portal/case-info';
import type { Eb3PortalCopy } from '@/lib/portal/eb3-copy';
import { formatDay } from '@/lib/portal/model';

export function RecentActivity({ items, text, locale }: { items: ActivityItem[]; text: Eb3PortalCopy; locale: PortalLocale }) {
  return (
    <section aria-label={text.activity.title} className="rounded-2xl border border-border bg-white p-5">
      <h2 className="text-lg font-semibold text-charcoal">{text.activity.title}</h2>
      {items.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">{text.activity.empty}</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {items.map((item) => (
            <li key={item.key} className="text-sm">
              <p className="text-xs text-muted-foreground">{formatDay(item.at, locale)}</p>
              <p className="font-medium text-charcoal">{item.title}</p>
              {item.description && <p className="whitespace-pre-line text-muted-foreground">{item.description}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
