---
applyTo: "apps/api/**"
---
# Backend qaydaları

- Modullar: auth, venues, menus, quotes, reservations, payments, partner, admin.
- Cavablar `docs/openapi.yaml` ilə tam uyğun olsun. Prefiks `/api/v1`.
- Bütün girişlər DTO ilə yoxlanılır, naməlum sahələr rədd edilir.
- İkiqat rezervasiyanın qarşısını verilənlər bazası alır: `(hallId, date)` üzrə aktiv qeydlərdə unikal indeks. "Əvvəl yoxla, sonra yaz" kifayət deyil.
- Bloklar və rezervasiyalar eyni "tutulmuş tarix" cədvəlini istifadə etsin.
- Müddəti bitən hold serverdə ləğv edilir. Fon işi gecikə bilər deyə oxuyanda da `expiresAt` yoxlanılır.
- OTP: 6 rəqəm, hash şəklində saxlanılır, 5 dəqiqə etibarlı, maksimum 5 cəhd, təkrar göndərmə 60 saniyədən bir, nömrə və IP üzrə limit.
- Cookie: httpOnly, Secure, SameSite=Lax. Dəyişdirici sorğularda `Origin` yoxlanılır.
- Webhook imzası yoxlanılır və idempotentdir. Rezervasiya yaratmada `Idempotency-Key` dəstəklənir.
- Hər resursda sahiblik yoxlanılır (başqasının ID-si 404 qaytarır).
- Loglarda OTP, token, kart məlumatı olmasın.
- SMS və ödəniş provayderləri interfeys arxasında olsun, development üçün saxta (mock) versiya. Saxta versiya production-da işə düşməsin.
- Dəyişikliklər Prisma migration ilə. Seed: bir neçə məkan, zal, menyu və hər roldan istifadəçi.
