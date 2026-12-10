---
agent: agent
description: "Backend: rezervasiya və ödəniş"
---
# Backend: rezervasiya və ödəniş

`/reservations*`, `/payments/webhook`, PDF qəbz, 15 dəqiqəlik hold, idempotentlik, mock ödəniş provayderi.
Test: eyni zal və tarixə paralel 20 sorğudan yalnız biri uğurlu olmalıdır.

Əvvəlcə plan yaz və təsdiqimi gözlə. `docs/openapi.yaml`-dan kənara çıxma.
Sonda `lint`, `typecheck`, testlər və `build` işlət, nəticəni göstər.
Nəyi etmədiyini və nəyin yoxlanmadığını açıq yaz.
