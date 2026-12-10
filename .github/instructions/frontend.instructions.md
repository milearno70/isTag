---
applyTo: "apps/web/**"
---
# Frontend qaydaları

- Server Components default-dur. `"use client"` yalnız interaktivlik lazım olanda.
- Server məlumatı TanStack Query ilə. Zustand yalnız menyu seçimi və müqayisə səbəti üçün.
- API tipləri `openapi-typescript` ilə generasiya olunur. Əl ilə tip yazma.
- Sorğular nisbi `/api/v1` ünvanına gedir (Next `rewrites`). Ünvanı `API_URL` env təyin edir.
- Autentifikasiya httpOnly cookie ilədir. Tokeni `localStorage`-da saxlama.
- Hər məlumat ekranında 4 hal olsun: yüklənir, boş, xəta (təkrar cəhd ilə), uğurlu.
- Formalar `react-hook-form` + `zod`. Göndərmə zamanı düymə deaktiv olsun.
- Filtrlər URL-də saxlanılsın (yeniləmə və geri düyməsi işləməlidir).
- 15 dəqiqəlik taymer `expiresAt`-dən hesablanır, səhifə yenilənəndə sıfırlanmır.
- Mobile-first. 360px enində üfüqi sürüşmə olmasın (müqayisə cədvəli öz konteynerində sürüşsün).
- Əlçatanlıq: label, klaviatura ilə idarə, görünən focus, modalda focus trap və Esc, şəkillərdə `alt`.
- Şəkillər `next/image`. İctimai səhifələrdə `generateMetadata`.
- Figma verilibsə ona uy. Verilməyibsə sadə və ardıcıl komponentlər yaz, brend rəngi uydurub koda səpələmə (tokenlərdə saxla).
