"use client";

import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import type { District } from "@/lib/districts";
import { todayInBaku } from "@/lib/format";
import { createHomeSearchSchema, type HomeSearchValues } from "@/lib/home-search";

const fieldClass = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm text-slate-900 outline-none transition focus:border-brand-blue focus:ring-2 focus:ring-brand-blue/20";

export function HomeSearchForm({ districts: displayDistricts }: { districts: readonly District[] }) {
  const router = useRouter();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<HomeSearchValues>({
    defaultValues: { district: "", date: "", guests: "" },
  });

  const onSubmit = async (values: HomeSearchValues) => {
    const result = createHomeSearchSchema(todayInBaku()).safeParse(values);
    if (!result.success) {
      for (const issue of result.error.issues) {
        const field = issue.path[0];
        if (field === "district" || field === "date" || field === "guests") {
          setError(field, { type: "validate", message: issue.message });
        }
      }
      return;
    }

    const params = new URLSearchParams();
    if (result.data.district) params.set("district", result.data.district);
    if (result.data.date) params.set("date", result.data.date);
    if (result.data.guests) params.set("guests", result.data.guests);
    const query = params.toString();
    router.push(query ? `/venues?${query}` : "/venues");
  };

  return (
    <form
      noValidate
      onSubmit={handleSubmit(onSubmit)}
      className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl shadow-slate-950/10 sm:grid-cols-2 sm:p-5 lg:grid-cols-[1.2fr_1fr_0.8fr_auto] lg:items-end"
    >
      <label className="text-sm font-medium text-slate-700">
        Rayon
        <select
          {...register("district")}
          className={fieldClass}
          aria-invalid={Boolean(errors.district)}
          aria-describedby={errors.district ? "home-district-error" : undefined}
        >
          <option value="">Bütün rayonlar</option>
          {displayDistricts.map((district) => (
            <option key={district} value={district}>{district}</option>
          ))}
        </select>
        {errors.district && <span id="home-district-error" role="alert" className="mt-1 block text-xs text-red-700">{errors.district.message}</span>}
      </label>

      <label className="text-sm font-medium text-slate-700">
        Tədbir tarixi
        <input
          {...register("date")}
          type="date"
          min={todayInBaku()}
          className={fieldClass}
          aria-invalid={Boolean(errors.date)}
          aria-describedby={errors.date ? "home-date-error" : undefined}
        />
        {errors.date && <span id="home-date-error" role="alert" className="mt-1 block text-xs text-red-700">{errors.date.message}</span>}
      </label>

      <label className="text-sm font-medium text-slate-700">
        Qonaq sayı
        <input
          {...register("guests")}
          type="number"
          min={1}
          max={99999}
          inputMode="numeric"
          className={fieldClass}
          aria-invalid={Boolean(errors.guests)}
          aria-describedby={errors.guests ? "home-guests-error" : undefined}
        />
        {errors.guests && <span id="home-guests-error" role="alert" className="mt-1 block text-xs text-red-700">{errors.guests.message}</span>}
      </label>

      <button
        type="submit"
        disabled={isSubmitting}
        className="min-h-12 rounded-lg bg-brand-blue px-6 py-3 font-semibold text-white transition hover:bg-brand-navy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold disabled:cursor-wait disabled:opacity-70"
      >
        Məkan tap
      </button>
    </form>
  );
}
