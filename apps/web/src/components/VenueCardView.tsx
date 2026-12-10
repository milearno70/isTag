import Image from "next/image";
import Link from "next/link";
import type { VenueCard } from "@/lib/api/server";
import { categoryLabels, formatMoney } from "@/lib/format";

export function VenueCardView({ venue }: { venue: VenueCard }) {
  return (
    <Link href={`/venues/${venue.id}`} className="block overflow-hidden rounded-xl border border-slate-200 bg-white hover:shadow-md">
      <Image src={venue.coverUrl} alt={venue.name} width={800} height={500} unoptimized={venue.coverUrl.endsWith(".svg")} className="aspect-[8/5] w-full object-cover" />
      <div className="space-y-1 p-4">
        <h2 className="break-words font-semibold">{venue.name}</h2>
        <p className="text-sm text-slate-600">{categoryLabels[venue.category]} · {venue.district}</p>
        <p className="text-sm">★ {venue.rating.toFixed(1)} ({venue.reviewCount} rəy) · {venue.maxCapacity} nəfərədək</p>
        <p className="font-medium">Adambaşı {formatMoney(venue.minPerPerson)}-dan</p>
      </div>
    </Link>
  );
}
