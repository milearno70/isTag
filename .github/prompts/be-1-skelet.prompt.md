---
agent: agent
description: "Backend: skelet və baza"
---
# Backend: skelet və baza

`apps/api` qur: NestJS, Prisma, PostgreSQL (docker-compose), `/api/v1` prefiksi, vahid xəta formatı, validasiya, `.env.example`, health yoxlaması.
`openapi.yaml`-a uyğun Prisma sxemi, migration və seed.

Əvvəlcə plan yaz və təsdiqimi gözlə. `docs/openapi.yaml`-dan kənara çıxma.
Sonda `lint`, `typecheck`, testlər və `build` işlət, nəticəni göstər.
Nəyi etmədiyini və nəyin yoxlanmadığını açıq yaz.
