import { CategoryLinks } from "@/components/CategoryLinks";
import { HomeHero } from "@/components/HomeHero";
import { TrustIndicators } from "@/components/TrustIndicators";

export const dynamic = "force-dynamic";

export default function Home() {
  return (
    <div className="space-y-5">
      <HomeHero />
      <TrustIndicators />
      <CategoryLinks />
    </div>
  );
}
