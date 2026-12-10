# Frontend status

Date: 2026-12-10
Branch: `feature/fe-2`

## Done

- Created the `feature/fe-2` branch.
- Added the agreed district list in `apps/web/src/lib/districts.ts`, sorted for display with Azerbaijani `localeCompare`.
- Replaced the district text input with a labeled select and an empty “Bütün rayonlar” option.
- Canonicalized known URL district values case-insensitively with the Azerbaijani locale. Unknown values are omitted from the API query and shown in an Azerbaijani `role="status"` message.
- Confirmed the mock already compares district names with `toLocaleLowerCase("az")`; smoke-tested case-insensitive matching and unknown-district response (`200`, empty `items`, `total: 0`). No mock source change was needed.
- Frontend checks:
  - `npm test`: passed (1 test file, 19 tests).
  - `npm run lint`: passed.
  - `npm run typecheck`: passed.
  - `npm run build`: passed.

## Commitöncəsi yoxlama

1. **360px daşma — keçdi.** `innerWidth=360`, `scrollWidth=345`; üfüqi daşma müşahidə olunmadı.
2. **Yüklənir/boş nəticə/API xətası — yoxlaya bilmədim (qismən).** Boş nəticə ekranı yoxlanıb. API əlçatmazkən xəta ekranı, Azərbaycan dilində mesaj və “Yenidən cəhd et” düyməsi göründü. Loading vəziyyətinin komponentdə `role="status"` ilə verildiyi təsdiqləndi, amma onu ekranda saxlamaq üçün gecikdirilmiş API cavabı simulyasiya edilmədi.
3. **Yanlış rayon daxiletmələri — keçdi.** Naməlum rayon API filtrinə göndərilmədi və xəbərdarlıq göstərildi; kiçik hərfli rayon kanonik yazılışa çevrildi. Təkrarlanan `district` parametrində ilk dəyər istifadə olundu.
4. **Klaviatura və fokus — keçdi.** Rayon klaviatura ilə seçilib göndərildi, görünən fokus müşahidə olundu; kateqoriya, tarix və qonaq sayı URL-də saxlanıldı.
5. **Geri və təmizləmə — keçdi.** Brauzerin geri düyməsindən sonra select URL-dəki rayonla uyğun gəldi; filtri təmizləyəndə boş seçim, geri qayıdanda əvvəlki rayon bərpa olundu.
6. **Kart qiyməti — keçdi.** API-dən gələn `4500` qəpik kartda `45.00 ₼` kimi göstərildi.

## Yoxlanmayan

- Ekran oxuyucusunda naməlum rayon xəbərdarlığının elan edilməsi ayrıca yoxlanmayıb; elementdə `role="status"` var.
- Mock-un tarix filtri və tarix/qonaq üçün istifadəçiyə görünən yoxlama mesajları hələ həyata keçirilməyib.
- Foto qalereyası və müvəqqəti menyu səhifəsi hələ həyata keçirilməyib.
- Real API yoxlanmayıb; `apps/api` bu işin əhatəsinə daxil deyil.
- Yüklənmə vəziyyətinin gecikdirilmiş şəbəkə cavabında görünmə müddəti yoxlanmayıb.

## Razılaşmalar

- Frontend və backend rayon siyahısı razılaşdırılıb: Abşeron, Binəqədi, Xətai, Xəzər, Qaradağ, Nərimanov, Nəsimi, Nizami, Pirallahı, Sabunçu, Səbail, Suraxanı, Yasamal. Yazılışlar dəqiq saxlanılır; yeni rayon yalnız backendçi ilə razılaşdırıldıqdan sonra əlavə olunur.
- Siyahı yalnız `apps/web/src/lib/districts.ts` faylında saxlanılır. Ekranda `localeCompare(..., "az")` ilə sıralanır.
- `FilterForm` rayon üçün `<select>` istifadə edir; boş seçim “Bütün rayonlar”dır. Rayonun option `value` və label-i eyni olur, URL-ə seçilmiş rayonun dəqiq yazılışı göndərilir.
- Mock rayonları `toLocaleLowerCase("az")` ilə böyük/kiçik hərfə həssas olmadan müqayisə edir. Siyahıda olmayan rayon sorğusu `200` və `items: []` qaytarır, `400` yox.
- Mock-dakı rayonların indiki yazılışları (`Nərimanov`, `Səbail`, `Yasamal`, `Xətai`) razılaşdırılmış siyahı ilə hərf-hərf eynidir.
- URL-də siyahıda olmayan rayon olduqda select-də “Bütün rayonlar” seçilir və xəbərdarlıq göstərilir. Uyğunsuz filtr backend/mock-a göndərilmir; nəticələr bütün rayonları əhatə edir. İstifadəçi təsdiqlənmiş rayonu seçə və ya axtarışı boş rayonla davam etdirə bilər.

## Yenilənmiş plan

1. **Tamamlandı:** razılaşdırılmış rayon siyahısı, lokallaşdırılmış müqayisə və sıralama, select, URL canonicalization, naməlum rayon xəbərdarlığı və testlər. Fayllar: `apps/web/src/lib/districts.ts`, `apps/web/src/lib/filters.ts`, `apps/web/src/lib/filters.test.ts`, `apps/web/src/components/FilterForm.tsx`, `apps/web/src/app/venues/(list)/page.tsx`. Mock-un rayon davranışı mövcud idi və yoxlandı.
2. `GET /venues` mock cavabında deterministik saxta tarixlərə əsaslanan `date` filtri əlavə etmək. Fayl: `apps/web/mock/server.mjs`.
3. Keçmiş tarix və sıfır/mənfi qonaq sayı üçün Azərbaycan dilində görünən mesajlar əlavə etmək; cari günü `Asia/Baku` ilə hesablamaq. Fayllar: `apps/web/src/lib/filters.ts`, `apps/web/src/lib/filters.test.ts`, `apps/web/src/app/venues/(list)/page.tsx`, lazım olarsa `apps/web/src/components/FilterForm.tsx`.
4. Klaviatura ilə idarə olunan foto qalereyası hazırlayıb məkan profilinə qoşmaq. Fayllar: `apps/web/src/components/PhotoGallery.tsx` (yeni), `apps/web/src/app/venues/[venueId]/page.tsx`.
5. Məkan profilindən `/venues/[venueId]/menu` səhifəsinə link və menyu məzmunu fe-3-ə saxlanılan müvəqqəti səhifə əlavə etmək. Fayllar: `apps/web/src/app/venues/[venueId]/page.tsx`, `apps/web/src/app/venues/[venueId]/menu/page.tsx` (yeni).
6. **Tamamlandı:** test, lint, typecheck və build işlədildi; nəticələr `docs/status/frontend.md`-də qeydə alındı.

## Remaining

- Mock tarix filtri, tarix/qonaq validasiya mesajları, qalereya və müvəqqəti menyu səhifəsi qalıb.
- Ekran oxuyucusunda naməlum rayon xəbərdarlığının elan edilməsi ayrıca yoxlanmalıdır.
- Menyu üçün müvəqqəti səhifə fe-2-dədir; menyunun özü fe-3-ə aiddir.
- Real API yoxlanmayıb.

## Backend needs

- Rayon siyahısı backendçi ilə razılaşdırılıb; bu addım üçün əlavə backend işi lazım deyil.
- Sonrakı real menyu inteqrasiyası üçün mövcud `GET /venues/{venueId}/menu` müqaviləsinin backend tətbiqi lazımdır. `docs/openapi.yaml` dəyişdirilməyib.

## Build note

- `next build` completed successfully but warned that `C:\Users\TUF\package-lock.json` is outside the repository and was ignored by Turbopack.
