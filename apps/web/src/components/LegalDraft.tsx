export function LegalDraft({ title, sections }: { title: string; sections: Array<[string, string]> }) {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <p className="rounded-xl border border-amber-400 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">
        Qaralama: bu mətn hələ hüquqi yoxlamadan keçməyib və qüvvədə olan sənəd deyil.
      </p>
      <h1 className="mt-6 text-3xl font-extrabold">{title}</h1>
      {sections.map(([heading, body]) => (
        <section key={heading} className="mt-6">
          <h2 className="text-lg font-bold">{heading}</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">{body}</p>
        </section>
      ))}
    </main>
  );
}
