import Link from "next/link";

export function SiteHeader() {
  return (
    <header className="border-b border-slate-200 bg-white">
      <nav
        aria-label="Əsas naviqasiya"
        className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4"
      >
        <Link href="/" className="flex shrink-0 items-center gap-2 text-brand-navy">
          <span aria-hidden="true" className="grid size-9 place-items-center rounded-full border-2 border-brand-gold font-serif text-lg">
            İ
          </span>
          <span className="text-lg font-bold tracking-tight">İS-TAG</span>
        </Link>
        <div className="flex items-center gap-5 text-sm font-medium sm:gap-8">
          <Link href="/" className="text-brand-navy hover:text-brand-blue">Ana səhifə</Link>
          <Link href="/venues" className="text-slate-600 hover:text-brand-navy">Məkanlar</Link>
        </div>
      </nav>
    </header>
  );
}
