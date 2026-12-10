import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { cache } from "react";
import { ApiError, getVenue } from "@/lib/api/server";
import { categoryLabels } from "@/lib/format";

type Props = { params: Promise<{ venueId: string }> };

const load = cache(async (venueId: string) => {
  try {
    return await getVenue(venueId);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const venue = await load((await params).venueId);
  return { title: venue.name, description: venue.description };
}

export default async function VenuePage({ params }: Props) {
  const venue = await load((await params).venueId);
  return (
    <article className="space-y-6">
      <header>
        <h1 className="break-words text-2xl font-bold">{venue.name}</h1>
        <p className="text-slate-600">{categoryLabels[venue.category]} · {venue.address}</p>
        <p>★ {venue.rating.toFixed(1)} ({venue.reviewCount} rəy)</p>
      </header>
      <p>{venue.description}</p>
      {venue.halls.map((hall) => (
        <section key={hall.id} className="space-y-3">
          <h2 className="text-xl font-semibold">{hall.name} · {hall.capacity} nəfərədək</h2>
          <ul className="grid gap-3 sm:grid-cols-3">
            {hall.photos.map((src, i) => (
              <li key={i}>
                <Image src={src} alt={`${hall.name}, foto ${i + 1}`} width={800} height={500} unoptimized={src.endsWith(".svg")} className="rounded-lg" />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </article>
  );
}
