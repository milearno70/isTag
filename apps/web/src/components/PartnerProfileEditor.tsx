"use client";

import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/AppProvider";

type VenueOption = { id: string; name: string };
type Profile = {
  id: string; name: string; description: string; district: string; address: string;
  phone: string | null; website: string | null; coverUrl: string | null; approvedCoverUrl?: string | null;
  coverImageStatus?: "PENDING" | "APPROVED" | "REJECTED"; coverImageRejectionReason?: string | null;
  cuisineTags: string[]; features: string[]; priceLevel: number | null; isVerified: boolean;
};

export function PartnerProfileEditor() {
  const { user, firebaseUser } = useApp();
  const [venues, setVenues] = useState<VenueOption[]>([]);
  const [venueId, setVenueId] = useState("");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const headers = useCallback(async () => {
    const result: Record<string, string> = { "Content-Type": "application/json" };
    if (firebaseUser) {
      const token = await firebaseUser.getIdToken().catch(() => "");
      if (token) result.Authorization = "Bearer " + token;
    }
    return result;
  }, [firebaseUser]);

  useEffect(() => {
    if (user?.role !== "PARTNER") return;
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/v1/partner/venues", { cache: "no-store", headers: await headers() });
        const items = await response.json().catch(() => null);
        if (!response.ok || !Array.isArray(items)) {
          throw new Error(items?.message || "Restoran siyahısı yüklənmədi.");
        }
        if (cancelled) return;
        setVenues(items);
        setVenueId((current) => current && items.some((venue: VenueOption) => venue.id === current) ? current : items[0]?.id ?? "");
        if (items.length === 0) setMessage("Hesabınıza bağlı restoran tapılmadı. Administratorla əlaqə saxlayın.");
      } catch (error) {
        if (!cancelled) setMessage(error instanceof Error ? error.message : "Restoran siyahısı yüklənmədi. Şəbəkəni yoxlayın.");
      }
    })();
    return () => { cancelled = true; };
  }, [user, headers]);

  const loadProfile = useCallback(async () => {
    if (!venueId) {
      setProfile(null);
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/v1/partner/venues/${encodeURIComponent(venueId)}/profile`, { cache: "no-store", headers: await headers() });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.venue) {
        throw new Error(data?.message || "Profil məlumatları yüklənmədi.");
      }
      setProfile(data.venue);
    } catch (error) {
      setProfile(null);
      setMessage(error instanceof Error ? error.message : "Profil məlumatları yüklənmədi. Şəbəkəni yoxlayın.");
    } finally {
      setBusy(false);
    }
  }, [venueId, headers]);

  useEffect(() => { void Promise.resolve().then(loadProfile); }, [loadProfile]);

  function update<K extends keyof Profile>(key: K, value: Profile[K]) {
    setProfile((current) => current ? { ...current, [key]: value } : current);
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile) return;
    setSaving(true);
    setMessage("");
    const payload = {
      name: profile.name,
      description: profile.description,
      district: profile.district,
      address: profile.address,
      phone: profile.phone || null,
      website: profile.website || null,
      coverUrl: profile.coverUrl || null,
      cuisineTags: profile.cuisineTags,
      features: profile.features,
      priceLevel: profile.priceLevel,
    };
    try {
      const response = await fetch(`/api/v1/partner/venues/${encodeURIComponent(venueId)}/profile`, {
        method: "PATCH", headers: await headers(), body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.venue) {
        throw new Error(data?.message || "Profil saxlanılmadı.");
      }
      setProfile((current) => current ? { ...current, ...data.venue } : current);
      setMessage("Restoran profili saxlanıldı.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Profil saxlanılmadı. Şəbəkəni yoxlayın.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="mx-auto min-h-[70vh] max-w-4xl px-4 py-10 sm:px-6">
      <div className="mb-7">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#B58B4A]">RESTAURANT PROFILE</p>
        <h1 className="mt-2 text-3xl font-bold text-slate-900 dark:text-white">Restoran profili</h1>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Axtarışda görünən restoran məlumatlarını yeniləyin.</p>
      </div>
      <label className="mb-5 grid max-w-md gap-1.5 text-sm font-semibold">Restoran
        <select value={venueId} onChange={(e) => setVenueId(e.target.value)} className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-950">
          {venues.map((venue) => <option key={venue.id} value={venue.id}>{venue.name}</option>)}
        </select>
      </label>
      {busy && <p className="text-sm text-slate-500">Yüklənir...</p>}
      {profile && !busy && (
        <form onSubmit={save} className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-2">
          <label className="grid gap-1.5 text-sm">Restoran adı<input required minLength={2} maxLength={120} value={profile.name} onChange={(e) => update("name", e.target.value)} className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700" /></label>
          <label className="grid gap-1.5 text-sm">Rayon<input required value={profile.district} onChange={(e) => update("district", e.target.value)} className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700" /></label>
          <label className="grid gap-1.5 text-sm sm:col-span-2">Ünvan<input required value={profile.address} onChange={(e) => update("address", e.target.value)} className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700" /></label>
          <label className="grid gap-1.5 text-sm">Telefon<input type="tel" inputMode="tel" value={profile.phone ?? ""} onChange={(e) => update("phone", e.target.value)} placeholder="+994501234567" className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700" /></label>
          <label className="grid gap-1.5 text-sm">Vebsayt (HTTPS)<input type="url" pattern="https://.+" title="HTTPS link daxil edin" value={profile.website ?? ""} onChange={(e) => update("website", e.target.value)} placeholder="https://example.az" className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700" /></label>
          <label className="grid gap-1.5 text-sm sm:col-span-2">Cover şəkli URL (HTTPS)<input type="url" pattern="https://.+" title="HTTPS şəkil linki daxil edin" value={profile.coverUrl ?? ""} onChange={(e) => update("coverUrl", e.target.value)} className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700" /><span className="text-xs text-slate-500">Yeni şəkil admin təsdiqindən sonra yayımlanacaq. Təsdiqlənmiş hazırkı şəkil bu müddətdə görünməyə davam edir.</span>{profile.coverImageStatus === "PENDING" && <span role="status" className="text-xs font-semibold text-amber-700">Yeni şəkil yoxlama gözləyir.</span>}{profile.coverImageStatus === "REJECTED" && profile.coverImageRejectionReason && <span className="text-xs text-rose-600">Rədd səbəbi: {profile.coverImageRejectionReason}</span>}{profile.approvedCoverUrl && <span className="text-xs text-slate-500">Hazırda yayımlanan şəkil: {profile.approvedCoverUrl}</span>}</label>
          <label className="grid gap-1.5 text-sm sm:col-span-2">Təsvir<textarea required minLength={20} maxLength={2000} rows={4} value={profile.description} onChange={(e) => update("description", e.target.value)} className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700" /></label>
          <label className="grid gap-1.5 text-sm">Mətbəx etiketləri (vergüllə)<input value={profile.cuisineTags.join(", ")} onChange={(e) => update("cuisineTags", e.target.value.split(",").map((x) => x.trim()).filter(Boolean))} placeholder="Italian, Japanese" className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700" /></label>
          <label className="grid gap-1.5 text-sm">İmkanlar (vergüllə)<input value={profile.features.join(", ")} onChange={(e) => update("features", e.target.value.split(",").map((x) => x.trim()).filter(Boolean))} placeholder="Terrace, Parking" className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700" /></label>
          <label className="grid gap-1.5 text-sm">Qiymət səviyyəsi
            <select value={profile.priceLevel ?? ""} onChange={(e) => update("priceLevel", e.target.value ? Number(e.target.value) : null)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950">
              <option value="">Təyin edilməyib</option><option value="1">₼</option><option value="2">₼₼</option><option value="3">₼₼₼</option><option value="4">₼₼₼₼</option>
            </select>
          </label>
          <div className="flex items-center gap-2 text-xs text-slate-500">
            {profile.isVerified ? <span className="rounded-full bg-emerald-50 px-2 py-1 font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">Təsdiqlənib</span> : <span>Admin təsdiqi gözlənilir</span>}
          </div>
          {message && <p role="status" className="sm:col-span-2 text-sm text-slate-600 dark:text-slate-300">{message}</p>}
          <button type="submit" disabled={saving} className="sm:col-span-2 rounded-xl bg-[#142D63] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Saxlanılır..." : "Profili saxla"}</button>
        </form>
      )}
    </main>
  );
}
