"use client";

import { useState } from "react";
import { useApp } from "@/components/AppProvider";

type Message = { role: "user" | "assistant"; content: string };

export function RestaurantAssistant() {
  const { user, firebaseUser, openOtpModal } = useApp();
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clean = question.trim();
    if (clean.length < 5 || busy) return;
    if (!user) { openOtpModal(); return; }
    setBusy(true);
    setError("");
    setQuestion("");
    setMessages((items) => [...items, { role: "user", content: clean }]);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (firebaseUser) {
        const token = await firebaseUser.getIdToken().catch(() => "");
        if (token) headers.Authorization = "Bearer " + token;
      }
      const response = await fetch("/api/v1/assistant", {
        method: "POST",
        headers,
        body: JSON.stringify({ question: clean }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.message || "AI cavabı almaq mümkün olmadı.");
      setMessages((items) => [...items, { role: "assistant", content: data.answer }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Xəta baş verdi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto min-h-[70vh] w-full max-w-4xl px-4 py-10 sm:px-6">
      <div className="mb-7">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#B58B4A]">IS-TAG AI</p>
        <h1 className="mt-2 text-3xl font-bold text-slate-900 dark:text-white">Restoran seçməkdə kömək</h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-500 dark:text-slate-400">Mətbəx, rayon, büdcə və qonaq sayı barədə yazın. Köməkçi yalnız təsdiqlənmiş restoran məlumatlarından istifadə edir; real masa boşluğunu rezervasiyadan əvvəl ayrıca yoxlayır.</p>
      </div>
      <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6">
        <div role="log" aria-live="polite" aria-relevant="additions text" aria-label="Assistant conversation" className="min-h-64 space-y-4">
          {messages.length === 0 && (
            <div className="rounded-2xl bg-[#F8F5EC] p-5 text-sm text-slate-700 dark:bg-slate-800 dark:text-slate-200">
              Məsələn: “Bakıda Nizami tərəfdə, iki nəfər üçün sakit və orta büdcəli italyan restoranı tövsiyə et.”
            </div>
          )}
          {messages.map((message, index) => (
            <div key={index} className={message.role === "user" ? "ml-auto max-w-[88%] rounded-2xl rounded-br-sm bg-[#142D63] p-4 text-sm text-white" : "mr-auto max-w-[92%] rounded-2xl rounded-bl-sm bg-slate-100 p-4 text-sm leading-relaxed text-slate-800 dark:bg-slate-800 dark:text-slate-100"}>
              <p className="mb-1 text-[10px] font-bold uppercase tracking-wider opacity-65">{message.role === "user" ? "Siz" : "IS-TAG AI"}</p>
              <p className="whitespace-pre-wrap">{message.content}</p>
            </div>
          ))}
          {busy && <p className="text-sm text-slate-500">Restoran məlumatları təhlil edilir...</p>}
        </div>
        {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-950/30 dark:text-rose-300">{error}</p>}
        <form onSubmit={submit} className="mt-5 flex flex-col gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
          <label htmlFor="assistant-question" className="sr-only">Restoran axtarışı üçün sualınız</label>
          <textarea id="assistant-question" required minLength={5} value={question} onChange={(event) => setQuestion(event.target.value)} rows={3} maxLength={800} placeholder="Hansı restoranı axtarırsınız?" className="w-full resize-y rounded-xl border border-slate-300 bg-white p-3 text-sm outline-none focus:border-[#B58B4A] dark:border-slate-700 dark:bg-slate-950" />
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-slate-400">{question.length}/800</span>
            <button type="submit" disabled={busy || question.trim().length < 5} className="rounded-xl bg-[#142D63] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1B3D82] disabled:opacity-50">{busy ? "Gözləyin..." : "Göndər"}</button>
          </div>
        </form>
      </section>
    </main>
  );
}
