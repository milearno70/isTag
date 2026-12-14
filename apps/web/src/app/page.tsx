import { HomeShowcase } from "@/components/HomeShowcase";
import { listVenues } from "@/lib/api/server";

export const dynamic = "force-dynamic";

export default async function Home() {
  const { items } = await listVenues({ pageSize: 12 });
  return <HomeShowcase venues={items} />;
}
