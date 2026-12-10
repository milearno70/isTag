import Link from "next/link";
import { categoryLabels } from "@/lib/format";

export function CategoryLinks() {
  return (
    <section aria-labelledby="category-title" className="space-y-5 py-8">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-brand-gold">Sizə uyğun məkanı tapın</p>
          <h2 id="category-title" className="mt-2 text-2xl font-semibold tracking-tight text-brand-navy sm:text-3xl">
            Hər tədbirə uyğun məkan
          </h2>
        </div>
        <p className="text-sm text-slate-500">Kateqoriyaya görə seçin</p>
      </div>
      <nav aria-label="Məkan kateqoriyaları" className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-2">
        <Link
          href="/venues"
          className="shrink-0 rounded-xl bg-brand-blue px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-navy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold"
        >
          Bütün məkanlar
        </Link>
        {Object.entries(categoryLabels).map(([category, label]) => (
          <Link
            key={category}
            href={`/venues?category=${category}`}
            className="shrink-0 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-medium text-slate-700 transition hover:border-brand-gold hover:text-brand-navy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold"
          >
            {label}
          </Link>
        ))}
      </nav>
    </section>
  );
}
