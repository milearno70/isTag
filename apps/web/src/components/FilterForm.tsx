import type { VenueQuery } from "@/lib/api/server";
import type { FilterValidationErrors } from "@/lib/filters";
import { sortedDistricts } from "@/lib/districts";
import { categoryLabels, todayInBaku } from "@/lib/format";

const field = "mt-1 w-full rounded-lg border border-slate-300 bg-white p-2";

/** Adi GET forması: filtrlər URL-də qalır, JavaScript olmadan da işləyir. */
export function FilterForm({
  values = {},
  validationErrors = {},
}: {
  values?: VenueQuery;
  validationErrors?: FilterValidationErrors;
}) {
  return (
    <form action="/venues" className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5">
      <label className="text-sm">Kateqoriya
        <select name="category" defaultValue={values.category ?? ""} className={field}>
          <option value="">Hamısı</option>
          {Object.entries(categoryLabels).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </label>
      <label className="text-sm">Rayon
        <select
          name="district"
          defaultValue={values.district ?? ""}
          autoComplete="off"
          className={field}
        >
          <option value="">Bütün rayonlar</option>
          {sortedDistricts.map((district) => (
            <option key={district} value={district}>{district}</option>
          ))}
        </select>
      </label>
      <label className="text-sm">Tarix
        <input
          type="date"
          name="date"
          min={todayInBaku()}
          defaultValue={values.date}
          aria-invalid={Boolean(validationErrors.date)}
          aria-describedby={validationErrors.date ? "date-filter-error" : undefined}
          className={field}
        />
        {validationErrors.date && (
          <span id="date-filter-error" role="alert" className="mt-1 block text-xs text-red-700">
            {validationErrors.date}
          </span>
        )}
      </label>
      <label className="text-sm">Qonaq sayı
        <input
          type="number"
          name="guests"
          min={1}
          max={99999}
          defaultValue={values.guests}
          aria-invalid={Boolean(validationErrors.guests)}
          aria-describedby={validationErrors.guests ? "guests-filter-error" : undefined}
          className={field}
        />
        {validationErrors.guests && (
          <span id="guests-filter-error" role="alert" className="mt-1 block text-xs text-red-700">
            {validationErrors.guests}
          </span>
        )}
      </label>
      <button className="self-end rounded-lg bg-slate-900 p-2.5 font-medium text-white hover:bg-slate-700">Axtar</button>
    </form>
  );
}
