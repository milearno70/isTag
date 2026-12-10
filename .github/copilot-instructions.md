# İS-TAG: Copilot üçün ümumi qaydalar

## Layihə
Şadlıq sarayı, restoran və lounge rezervasiyası (MVP). Tələblər: `docs/TZ.md`.

## Struktur
- `apps/web`: Next.js (App Router), TypeScript, Tailwind CSS
- `apps/api`: NestJS, TypeScript, PostgreSQL, Prisma
- `docs/openapi.yaml`: frontend və backend arasında yeganə müqavilə

## Müqavilə qaydaları (ən vacib)
- Endpoint, sahə adı, status və ya xəta kodu uydurma. Yalnız `docs/openapi.yaml`-dakılardan istifadə et.
- Dəyişiklik lazımdırsa, əvvəl bunu bildir və `openapi.yaml`-a dəyişiklik təklif et. Kodu razılaşmadan sonra yaz.
- Pul tam ədəddir, qəpiklə (12.50 AZN = 1250). Float istifadə etmə.
- Tarix `YYYY-MM-DD`, vaxt anı ISO 8601 UTC. Ekranda `Asia/Baku` göstər.
- Xəta formatı: `{ "code": "...", "message": "...", "details": [] }`.

## Biznes qaydaları
- Qiymətin həqiqət mənbəyi serverdir. Brauzer yalnız ilkin hesablama göstərir.
- Bir zalda bir tarix üçün yalnız bir aktiv rezervasiya və ya blok ola bilər.
- Rezervasiya 15 dəqiqə saxlanılır. Bitmə vaxtı serverdən `expiresAt` ilə gəlir.
- Ödəniş yalnız provayderin imzalı webhook-u ilə təsdiqlənir, brauzer yönləndirməsi ilə yox.
- Müqayisədə maksimum 3 məkan.
- Rollar: CUSTOMER, PARTNER, ADMIN. Hər icazə serverdə yoxlanılır. Partner yalnız öz məkanını görür.

## İş qaydası
- Əvvəlcə qısa plan yaz, sonra kiçik addımlarla işlə.
- Tapşırıqdan kənar fayla toxunma, razılaşdırılmamış paket əlavə etmə.
- Hər addımın sonunda `lint`, `typecheck`, testlər və `build` işlət. Keçməyən işi "hazırdır" adlandırma.
- Tələb aydın deyilsə, fərz etmə, soruş.
- TypeScript `strict`. `any` və `@ts-ignore` istifadə etmə.
- İstifadəçiyə görünən mətnlər Azərbaycan dilində, kod ingiliscə.
- Sirləri koda yazma. `.env` istifadə et, `.env.example` saxla.
