import Link from "next/link";
import { notFound } from "next/navigation";
import { TableBookingForm } from "@/components/TableBookingForm";
import { getVenue } from "@/lib/api/server";

export default async function TableBookingPage({ params }: { params: Promise<{ venueId: string }> }) {
  const { venueId } = await params;
  const venue = await getVenue(venueId).catch(() => null);
  if (!venue || venue.category !== "RESTAURANT") notFound();
  return (
    <main className="min-h-[70vh] bg-[#F8F7F3] px-4 py-10 dark:bg-slate-950 sm:py-14">
      <div className="mx-auto mb-5 max-w-2xl">
        <Link href={`/venues/${venueId}`} className="text-sm font-semibold text-[#153375] hover:underline dark:text-[#F2B84B]">← Restoran səhifəsinə qayıt</Link>
      </div>
      <TableBookingForm venueId={venue.id} venueName={venue.name} />
    </main>
  );
}
