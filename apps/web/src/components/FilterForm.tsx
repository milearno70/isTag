import type { VenueQuery } from "@/lib/api/server";
import { categoryLabels, todayInBaku } from "@/lib/format";

const field = "mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-slate-900 outline-none transition focus:border-[#153375] focus:ring-2 focus:ring-[#153375]/15 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";

/** Adi GET forması: filtrlər URL-də qalır, JavaScript olmadan da işləyir. */
export function FilterForm({ values = {} }: { values?: VenueQuery }) {
  return (
    <form action="/venues" className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 text-slate-700 shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 sm:grid-cols-2 lg:grid-cols-5">
      <label className="text-sm">Kateqoriya
        <select name="category" defaultValue={values.category ?? ""} className={field}>
          <option value="">Hamısı</option>
          {Object.entries(categoryLabels).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </label>
      <label className="text-sm">Rayon
        <input name="district" defaultValue={values.district} maxLength={50} className={field} />
      </label>
      <label className="text-sm">Tarix
        <input type="date" name="date" min={todayInBaku()} defaultValue={values.date} className={field} />
      </label>
      <label className="text-sm">Qonaq sayı
        <input type="number" name="guests" min={1} max={99999} defaultValue={values.guests} className={field} />
      </label>
      <button className="self-end rounded-lg bg-[#153375] p-2.5 font-semibold text-white transition hover:bg-[#0E265A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#153375]">Axtar</button>
    </form>
  );
}
