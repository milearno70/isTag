import Link from "next/link";
import { notFound } from "next/navigation";
import { getVenue, getVenueMenu } from "@/lib/api/server";

export default async function PublicMenuPage({ params }: { params: Promise<{ venueId: string }> }) {
  const { venueId } = await params;
  const [venue, menu] = await Promise.all([
    getVenue(venueId).catch(() => null),
    getVenueMenu(venueId).catch(() => null),
  ]);
  if (!venue || !menu) notFound();
  return (
    <main className="mx-auto min-h-screen max-w-4xl px-4 py-10 sm:px-6">
      <div className="mb-7">
        <Link href={`/venues/${venue.id}`} className="text-xs font-semibold text-[#153375] hover:underline dark:text-[#F2B84B]">← {venue.name}</Link>
        <p className="mt-5 text-xs font-bold uppercase tracking-[0.18em] text-[#B58B4A]">PUBLIC MENU</p>
        <h1 className="mt-2 text-3xl font-bold text-slate-900 dark:text-white">{venue.name} — Menyu</h1>
        <p className="mt-2 text-sm text-slate-500">{venue.address}</p>
      </div>
      <div className="space-y-6">
        {menu.packages.map((pkg) => (
          <section key={pkg.id} className="rounded-2xl border border-slate-200 p-5 dark:border-slate-800">
            <div className="flex items-start justify-between gap-3">
              <div><h2 className="text-lg font-bold text-slate-900 dark:text-white">{pkg.name}</h2><p className="mt-1 text-xs text-slate-500">{pkg.type}</p></div>
              <strong className="shrink-0 text-sm text-[#153375] dark:text-[#F2B84B]">{pkg.pricePerPerson.toFixed(2)} AZN / nəfər</strong>
            </div>
            <ul className="mt-4 grid gap-2 sm:grid-cols-2">
              {pkg.dishes.map((dish) => <li key={dish.id} className="flex justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-slate-900"><span>{dish.name}</span><span className="text-slate-400">{dish.category}</span></li>)}
            </ul>
          </section>
        ))}
        {menu.extras.length > 0 && (
          <section className="rounded-2xl border border-slate-200 p-5 dark:border-slate-800">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Əlavə yeməklər</h2>
            <ul className="mt-4 space-y-2">
              {menu.extras.map((dish) => <li key={dish.id} className="flex justify-between gap-3 border-b border-slate-100 pb-2 text-sm dark:border-slate-800"><span>{dish.name}</span><span>{dish.pricePerPerson.toFixed(2)} AZN</span></li>)}
            </ul>
          </section>
        )}
      </div>
      <p className="mt-8 text-center text-xs text-slate-400">IS-TAG · Menyu məlumatı restoran tərəfindən təqdim olunur.</p>
    </main>
  );
}
