const benefits = [
  "Rayon üzrə seçim",
  "Tarixə görə axtarış",
  "Qonaq sayına görə filtr",
  "Qiyməti əvvəlcədən görün",
];

export function TrustIndicators() {
  return (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-3 py-5 text-sm text-slate-600 sm:grid-cols-4 sm:gap-3">
      {benefits.map((benefit) => (
        <li key={benefit} className="flex items-center justify-center gap-2 text-center sm:justify-start">
          <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-gold/10 text-sm font-bold text-brand-gold">✓</span>
          <span>{benefit}</span>
        </li>
      ))}
    </ul>
  );
}
