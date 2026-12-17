import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { VenueDetailView } from "@/components/VenueDetailView";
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
    <>
      {venue.category === "RESTAURANT" && (
        <div className="mx-auto max-w-6xl px-4 pt-5 sm:px-6">
          <Link
            href={`/venues/${venue.id}/table-booking`}
            className="inline-flex items-center justify-center rounded-xl bg-[#142D63] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#1B3D82]"
          >
            Restoranda masa rezerv et
          </Link>
        </div>
      )}
      <VenueDetailView venue={venue} menu={menu} meta={meta} />
    </>
  );
}
