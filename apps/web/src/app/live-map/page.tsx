import type { Metadata } from "next";
import { InteractiveBakuMap } from "@/components/InteractiveBakuMap";
import { LiveMapHeader } from "@/components/LiveMapHeader";
import { listVenues } from "@/lib/api/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Live Map" };

export default async function LiveMapPage() {
  const { items } = await listVenues({ pageSize: 12 });

  return (
    <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-6">
      <LiveMapHeader />

      <div className="mt-6">
        <InteractiveBakuMap venues={items} tall />
      </div>
    </div>
  );
}
