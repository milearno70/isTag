import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-lg px-4 py-16 text-center sm:px-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#C98620]">404</p>
        <h1 className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">
          Səhifə tapılmadı
        </h1>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          Axtardığınız məkan və ya səhifə mövcud deyil. Kataloqdan digər məkanlara baxa bilərsiniz.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link
            href="/"
            className="rounded-xl border border-slate-200 px-5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Ana səhifə
          </Link>
          <Link
            href="/venues"
            className="rounded-xl bg-[#153375] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#0E265A]"
          >
            Məkanlara qayıt
          </Link>
        </div>
      </div>
    </div>
  );
}
