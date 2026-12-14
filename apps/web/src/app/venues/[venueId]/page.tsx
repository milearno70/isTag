import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { VenueDetailView } from "@/components/VenueDetailView";
import { ApiError, getVenue, getVenueMenu } from "@/lib/api/server";
import { listVenueReviews } from "@/lib/mockStore";

type Props = {
  params: Promise<{ venueId: string }>;
  searchParams: Promise<{ date?: string; guests?: string }>;
};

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

export default async function VenuePage({ params, searchParams }: Props) {
  const { venueId } = await params;
  const sp = await searchParams;
  const { venue, menu } = await load(venueId);
  const initialReviews = listVenueReviews(venue.id);

  const initialDate = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : undefined;
  const initialGuests =
    sp.guests && /^[1-9]\d*$/.test(sp.guests) ? Number(sp.guests) : undefined;

  return (
    <VenueDetailView
      venue={venue}
      menu={menu}
      initialReviews={initialReviews}
      initialDate={initialDate}
      initialGuests={initialGuests}
    />
  );
}
