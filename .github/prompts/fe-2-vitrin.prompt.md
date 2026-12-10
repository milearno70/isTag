---
agent: agent
description: "Frontend: B2C vitrin"
---
# Frontend: B2C vitrin

Ana səhifə, kataloq və profil `apps/web`-də artıq var. Mövcud kodu oxu, aşağıdakılarla müqayisə et, çatışmayanı tamamla (rayon seçimi, foto qalereyası, profildən menyuya keçid).
- Filtrlər: kateqoriya (şadlıq sarayı, restoran, lounge), rayon, tarix, qonaq sayı. URL-də saxlanılsın.
- Səhifələmə, zal foto qalereyası, reytinqlər.
- SSR və SEO metadata.
- Keçmiş tarix və mənfi və ya sıfır qonaq sayı qəbul edilməsin.

Əvvəlcə plan yaz və təsdiqimi gözlə. `docs/openapi.yaml`-dan kənara çıxma.
Sonda `lint`, `typecheck`, testlər və `build` işlət, nəticəni göstər.
Nəyi etmədiyini və nəyin yoxlanmadığını açıq yaz.
