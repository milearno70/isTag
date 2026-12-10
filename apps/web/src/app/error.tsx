"use client";

export default function ErrorPage() {
  return (
    <div role="alert" className="space-y-3">
      <p>Məlumatı yükləmək mümkün olmadı.</p>
      <button onClick={() => window.location.reload()} className="rounded-lg bg-slate-900 px-4 py-2 text-white">
        Yenidən cəhd et
      </button>
    </div>
  );
}
