# Frontend status

Date: 2026-12-10
Branch: `feature/fe-2`

## Done

- Created the `feature/fe-2` branch.
- Implemented the Figma-referenced homepage with a responsive announcement bar, header, hero/search panel, feature strip, and category links. Unsupported navigation actions were omitted; links use existing routes and categories.
- Added the homepage search form with `react-hook-form` and `zod`; it submits the existing `district`, `date`, and `guests` query fields and shows Azerbaijani validation messages.
- Used the existing `/placeholder.svg` temporarily for the hero image; a production hero photo is not present in `apps/web/public`.
- Unified homepage and `/venues` date/guest validation through shared validation helpers. Invalid date formats, past dates, zero/negative guests, decimals, and values above 99999 are rejected with Azerbaijani messages; invalid URL values are not sent to the API.
- Added accessible field-level validation messages to the `/venues` filters (`role="alert"`, `aria-invalid`, and `aria-describedby`).
- Added deterministic date availability to the mock: the sample restaurant is unavailable on `2026-12-20`, while other dates retain the remaining sample venues.
- Added the agreed district list in `apps/web/src/lib/districts.ts`, sorted for display with Azerbaijani `localeCompare`.
- Replaced the district text input with a labeled select and an empty “Bütün rayonlar” option.
- Canonicalized known URL district values case-insensitively with the Azerbaijani locale. Unknown values are omitted from the API query and shown in an Azerbaijani `role="status"` message.
- Confirmed the mock already compares district names with `toLocaleLowerCase("az")`; smoke-tested case-insensitive matching and unknown-district response (`200`, empty `items`, `total: 0`). No mock source change was needed.
- Frontend checks:
  - `npm test`: passed (3 test files, 30 tests).
  - `npm run lint`: passed.
  - `npm run typecheck`: passed.
  - `npm run build`: passed.

## Figma ana səhifəsi üzrə yoxlama

- **360px:** horizontal scroll yoxdur; rayon klaviatura ilə seçildi, submit düyməsinə görünən fokusla çatıldı və form klaviatura ilə göndərildi.
- **768px:** iki sütunlu forma və səhifə düzülüşü pozulmadı; horizontal scroll yoxdur.
- **1440px:** hero və birsətirli search düzülüşü görünür; horizontal scroll yoxdur. Hero şəkli hələ placeholder-dır.
- **Loading:** gecikdirilmiş test API-si zamanı “Yüklənir…” göründü.
- **Empty:** Nəsimi filtri üçün boş nəticə və filtri sıfırlama linki göründü.
- **Error:** API əlçatmaz ediləndə Azərbaycan dilində xəta və “Yenidən cəhd et” düyməsi göründü. Bu qəsdən yaradılmış server xətasında React Server Component digest-i (#441) loglandı.
- **Invalid input:** ana səhifə və `/venues` formaları keçmiş və səhv formatlı tarix, `0` və mənfi qonaq sayı üçün Azərbaycan dilində mesaj göstərdi; səhv dəyərlər API sorğusuna daxil edilmədi.
- **Mock tarix filtri:** tarix verilməyəndə 4 nümunə məkan qaytarıldı; `2026-12-20` tarixində 3 məkan qaytarılıb dolu restoran çıxarıldı; `2026-12-21` tarixində restoran yenidən göründü. HTTP yoxlaması ayrıca mock prosesi/portda aparıldı, çünki artıq işləyən `4010` prosesi dəyişiklikdən əvvəl başladılmışdı.
- **Query:** `Nərimanov`, `2026-12-20`, `150` üçün URL `/venues?district=N%C9%99rimanov&date=2026-12-20&guests=150` oldu.
- **Qiymət müqaviləsi:** OpenAPI-də `minPerPerson` tam ədəddir; mock `4500` qaytardı və kart `45.00 ₼` göstərdi. Real API yoxlanmayıb.

## Commitöncəsi yoxlama

1. **360px daşma — keçdi.** `innerWidth=360`, `scrollWidth=345`; üfüqi daşma müşahidə olunmadı.
2. **Yüklənir/boş nəticə/API xətası — keçdi.** Gecikdirilmiş API ilə loading, Nəsimi filtri ilə boş nəticə, API əlçatmazkən isə xəta mesajı və təkrar cəhd düyməsi yoxlanıldı.
3. **Yanlış rayon daxiletmələri — keçdi.** Naməlum rayon API filtrinə göndərilmədi və xəbərdarlıq göstərildi; kiçik hərfli rayon kanonik yazılışa çevrildi. Təkrarlanan `district` parametrində ilk dəyər istifadə olundu.
4. **Klaviatura və fokus — keçdi.** Rayon klaviatura ilə seçilib göndərildi, görünən fokus müşahidə olundu; kateqoriya, tarix və qonaq sayı URL-də saxlanıldı.
5. **Geri və təmizləmə — keçdi.** Brauzerin geri düyməsindən sonra select URL-dəki rayonla uyğun gəldi; filtri təmizləyəndə boş seçim, geri qayıdanda əvvəlki rayon bərpa olundu.
6. **Kart qiyməti — keçdi.** API-dən gələn `4500` qəpik kartda `45.00 ₼` kimi göstərildi.

## Yoxlanmayan

- Ekran oxuyucusunda naməlum rayon xəbərdarlığının elan edilməsi ayrıca yoxlanmayıb; elementdə `role="status"` var.
- Mock tarix filtri yalnız sintetik fixture məlumatına əsaslanır; real API ilə tarix mövcudluğu yoxlanmayıb.
- Mövcud development prosesində mock server dəyişiklikdən əvvəl başladılıb; yeni tarix filtrini `4010`-da görmək üçün development server yenidən başladılmalıdır.
- Foto qalereyası və müvəqqəti menyu səhifəsi hələ həyata keçirilməyib.
- Real API yoxlanmayıb; `apps/api` bu işin əhatəsinə daxil deyil.

## Razılaşmalar

- Frontend və backend rayon siyahısı razılaşdırılıb: Abşeron, Binəqədi, Xətai, Xəzər, Qaradağ, Nərimanov, Nəsimi, Nizami, Pirallahı, Sabunçu, Səbail, Suraxanı, Yasamal. Yazılışlar dəqiq saxlanılır; yeni rayon yalnız backendçi ilə razılaşdırıldıqdan sonra əlavə olunur.
- Siyahı yalnız `apps/web/src/lib/districts.ts` faylında saxlanılır. Ekranda `localeCompare(..., "az")` ilə sıralanır.
- `FilterForm` rayon üçün `<select>` istifadə edir; boş seçim “Bütün rayonlar”dır. Rayonun option `value` və label-i eyni olur, URL-ə seçilmiş rayonun dəqiq yazılışı göndərilir.
- Mock rayonları `toLocaleLowerCase("az")` ilə böyük/kiçik hərfə həssas olmadan müqayisə edir. Siyahıda olmayan rayon sorğusu `200` və `items: []` qaytarır, `400` yox.
- Mock-dakı rayonların indiki yazılışları (`Nərimanov`, `Səbail`, `Yasamal`, `Xətai`) razılaşdırılmış siyahı ilə hərf-hərf eynidir.
- URL-də siyahıda olmayan rayon olduqda select-də “Bütün rayonlar” seçilir və xəbərdarlıq göstərilir. Uyğunsuz filtr backend/mock-a göndərilmir; nəticələr bütün rayonları əhatə edir. İstifadəçi təsdiqlənmiş rayonu seçə və ya axtarışı boş rayonla davam etdirə bilər.

## Yenilənmiş plan

1. **Tamamlandı:** razılaşdırılmış rayon siyahısı, lokallaşdırılmış müqayisə və sıralama, select, URL canonicalization, naməlum rayon xəbərdarlığı və testlər. Fayllar: `apps/web/src/lib/districts.ts`, `apps/web/src/lib/filters.ts`, `apps/web/src/lib/filters.test.ts`, `apps/web/src/components/FilterForm.tsx`, `apps/web/src/app/venues/(list)/page.tsx`. Mock-un rayon davranışı mövcud idi və yoxlandı.
2. **Tamamlandı:** `GET /venues` mock tarix filtrini deterministik availability fixture-i ilə tətbiq edir. Fayllar: `apps/web/mock/server.mjs`, `apps/web/mock/venue-filter.mjs`, `apps/web/mock/venue-filter.test.mjs`.
3. **Tamamlandı:** ana səhifə və `/venues` eyni tarix/qonaq validation qaydalarını və Azərbaycan dilində mesajları istifadə edir; URL-dən gələn yararsız dəyərlər görünən, əlçatan xəbərdarlıqla göstərilir və API sorğusundan çıxarılır. Fayllar: `apps/web/src/lib/search-validation.ts`, `apps/web/src/lib/home-search.ts`, `apps/web/src/lib/home-search.test.ts`, `apps/web/src/lib/filters.ts`, `apps/web/src/lib/filters.test.ts`, `apps/web/src/components/HomeSearchForm.tsx`, `apps/web/src/components/FilterForm.tsx`, `apps/web/src/app/venues/(list)/page.tsx`.
4. Klaviatura ilə idarə olunan foto qalereyası hazırlayıb məkan profilinə qoşmaq. Fayllar: `apps/web/src/components/PhotoGallery.tsx` (yeni), `apps/web/src/app/venues/[venueId]/page.tsx`.
5. Məkan profilindən `/venues/[venueId]/menu` səhifəsinə link və menyu məzmunu fe-3-ə saxlanılan müvəqqəti səhifə əlavə etmək. Fayllar: `apps/web/src/app/venues/[venueId]/page.tsx`, `apps/web/src/app/venues/[venueId]/menu/page.tsx` (yeni).
6. **Tamamlandı:** test, lint, typecheck və build işlədildi; nəticələr `docs/status/frontend.md`-də qeydə alındı.

## Remaining

- Qalereya və müvəqqəti menyu səhifəsi qalıb.
- Ekran oxuyucusunda naməlum rayon xəbərdarlığının elan edilməsi ayrıca yoxlanmalıdır.
- Menyu üçün müvəqqəti səhifə fe-2-dədir; menyunun özü fe-3-ə aiddir.
- Real API yoxlanmayıb.

## Backend needs

- Rayon siyahısı backendçi ilə razılaşdırılıb; bu addım üçün əlavə backend işi lazım deyil.
- Ana səhifə axtarışı mövcud `GET /venues` query sahələrindən istifadə edir; yeni endpoint və OpenAPI dəyişikliyi tələb olunmur. Real API-də tarix/qonaq filtrinin tətbiqi ayrıca yoxlanmalıdır.
- Sonrakı real menyu inteqrasiyası üçün mövcud `GET /venues/{venueId}/menu` müqaviləsinin backend tətbiqi lazımdır. `docs/openapi.yaml` dəyişdirilməyib.

## Build note

- `next build` completed successfully but warned that `C:\Users\TUF\package-lock.json` is outside the repository and was ignored by Turbopack.
