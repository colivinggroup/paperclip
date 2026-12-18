import { Identity } from "./Identity";

export function DepartmentRoster({ title, members, role, emptyMessage }: {
  title: string;
  members: readonly { id: string; name: string; image?: string | null }[];
  role: { id: string | null; label: string };
  emptyMessage: string;
}) {
  const sorted = members.toSorted((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

  return (
    <section aria-label={title} className="grid min-w-0 gap-3 rounded-xl border bg-card p-4 sm:p-5">
      <h2 className="text-base font-semibold">{title}</h2>
      {sorted.length ? (
        <ul className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {sorted.map(({ id, name, image }) => (
            <li key={id} className="flex min-w-0 items-center justify-between gap-2 rounded-lg border px-3 py-2">
              <Identity name={name} avatarUrl={image} size="sm" />
              {id === role.id && <span className="shrink-0 text-xs text-muted-foreground">{role.label}</span>}
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted-foreground">{emptyMessage}</p>}
    </section>
  );
}
