import Image from "next/image";
import { HomeSearchForm } from "@/components/HomeSearchForm";
import { sortedDistricts } from "@/lib/districts";

export function HomeHero() {
  return (
    <section aria-labelledby="home-hero-title" className="pb-2">
      <div className="relative isolate flex min-h-[430px] items-center overflow-hidden rounded-3xl bg-brand-navy px-6 py-12 sm:min-h-[500px] sm:px-10 lg:min-h-[520px] lg:px-14">
        <Image
          src="/placeholder.svg"
          alt=""
          aria-hidden="true"
          fill
          loading="eager"
          sizes="(max-width: 640px) 100vw, (max-width: 1280px) 92vw, 1152px"
          className="object-cover opacity-35"
        />
        <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-r from-brand-navy/95 via-brand-navy/90 to-brand-navy/80" />
        <div className="relative z-10 max-w-2xl pb-5 text-white sm:pb-10">
          <p className="mb-5 inline-flex rounded-full border border-white/35 bg-white/10 px-4 py-2 text-xs font-semibold uppercase tracking-[0.16em] text-brand-gold">
            Yadda qalan anlar buradan başlayır
          </p>
          <h1 id="home-hero-title" className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl lg:text-6xl">
            Xüsusi günlər üçün{" "}
            <span className="font-serif italic text-brand-gold">özəl məkan.</span>
          </h1>
          <p className="mt-5 max-w-xl text-base leading-7 text-white/85 sm:text-lg">
            Şadlıq sarayı, restoran və lounge-ları kəşf edin, tədbirinizə uyğun məkanı seçin.
          </p>
        </div>
      </div>
      <div className="relative z-20 mx-auto -mt-7 max-w-5xl px-3 sm:-mt-12 sm:px-5">
        <HomeSearchForm districts={sortedDistricts} />
      </div>
    </section>
  );
}
