import Link from "next/link";

export function AnnouncementBar() {
  return (
    <div className="bg-brand-navy px-4 py-2 text-center text-xs text-white sm:text-sm">
      <span>Xüsusi məkanlar, unudulmaz anlar.</span>{" "}
      <Link href="/venues" className="font-semibold text-brand-gold underline-offset-4 hover:underline">
        Məkanları kəşf et <span aria-hidden="true">↗</span>
      </Link>
    </div>
  );
}
