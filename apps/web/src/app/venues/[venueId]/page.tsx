import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { MenuCalculator } from "@/components/MenuCalculator";
import { ApiError, getVenue, getVenueMenu } from "@/lib/api/server";
import { VENUE_META } from "@/lib/mockData";

type Props = { params: Promise<{ venueId: string }> };

const load = cache(async (venueId: string) => {
  try {
    const [venue, menu] = await Promise.all([getVenue(venueId), getVenueMenu(venueId)]);
    return { venue, menu };
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { venue } = await load((await params).venueId);
  return { title: venue.name, description: venue.description };
}

export default async function VenuePage({ params }: Props) {
  const { venue, menu } = await load((await params).venueId);
  const meta = VENUE_META[venue.id];

  return (
    <article className="mx-auto max-w-6xl px-4 pt-6 sm:px-6">
      <nav aria-label="Breadcrumb" className="text-xs text-slate-500 dark:text-slate-400">
        <Link href="/" className="hover:text-slate-800 dark:hover:text-slate-200">
          Home
        </Link>
        <span className="mx-1.5">›</span>
        <Link href="/venues" className="hover:text-slate-800 dark:hover:text-slate-200">
          Venues
        </Link>
        <span className="mx-1.5">›</span>
        <span className="font-medium text-[#153375] dark:text-[#F2B84B]">{venue.name}</span>
      </nav>

      <header className="mt-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          {meta?.badge && (
            <span className="inline-block rounded-full bg-[#FFF8EB] px-3 py-1 text-[11px] font-bold text-[#C98620]">
              {meta.badge}
            </span>
          )}
          <h1 className="mt-2 break-words text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            {venue.name}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {meta?.categoryLabelEn ?? venue.category} · {venue.address}
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-bold dark:border-slate-800 dark:bg-slate-900">
          <span className="text-[#F59E0B]">★</span>
          <span>{venue.rating.toFixed(1)}</span>
          <span className="font-normal text-slate-400">({venue.reviewCount} reviews)</span>
        </div>
      </header>

      {/* Hall Galleries */}
      <div className="mt-8 space-y-8">
        {venue.halls.map((hall) => (
          <section key={hall.id} className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">{hall.name}</h2>
              <span className="text-xs font-semibold text-slate-500">
                Up to {hall.capacity} guests
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {hall.photos.map((src, i) => (
                <div
                  key={i}
                  className={`overflow-hidden rounded-2xl bg-slate-100 ${
                    i === 0 ? "sm:col-span-2 sm:row-span-2" : ""
                  }`}
                >
                  <Image
                    src={src}
                    alt={`${hall.name}, photo ${i + 1}`}
                    width={800}
                    height={520}
                    unoptimized
                    className="h-full w-full object-cover"
                  />
                </div>
              ))}
            </div>
          </section>
        ))}

        {/* Description & Amenities */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">About this space</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {venue.description}
          </p>
          <dl className="mt-6 grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 text-xs sm:grid-cols-3 dark:border-slate-800">
            <div>
              <dt className="text-slate-400">Catering</dt>
              <dd className="mt-0.5 font-bold text-slate-900 dark:text-white">
                {meta?.catering ?? "In-house menu"}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400">Parking &amp; Wi-Fi</dt>
              <dd className="mt-0.5 font-bold text-slate-900 dark:text-white">
                {meta?.parkingWifi ?? "Included"}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400">Outdoor ceremony</dt>
              <dd className="mt-0.5 font-bold text-slate-900 dark:text-white">
                {meta?.outdoorCeremony ?? "On request"}
              </dd>
            </div>
          </dl>
        </section>
      </div>

      {/* Interactive Menu Constructor + Server Quote Verifier */}
      <MenuCalculator venue={venue} menu={menu} />
    </article>
  );
}
