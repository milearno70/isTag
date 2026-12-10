---
agent: agent
description: "Frontend: OTP, rezervasiya, beh, kabinet"
---
# Frontend: OTP, rezervasiya, beh, kabinet

- OTP modalı (telefon +994, kod, təkrar göndərmə taymeri, səhv və bitmiş kod halları).
- Rezervasiya hold-u, `expiresAt` üzrə 15 dəqiqəlik geri sayım, bitəndə ödəniş bloklansın.
- Beh ödənişinə keçid. Qayıdanda status serverdən sorğulansın, URL parametrinə inanılmasın.
- Tarix artıq tutulubsa (409) aydın mesaj.
- Kabinet: aktiv və keçmiş bronlar, ləğv, PDF qəbz yükləmə.

Əvvəlcə plan yaz və təsdiqimi gözlə. `docs/openapi.yaml`-dan kənara çıxma.
Sonda `lint`, `typecheck`, testlər və `build` işlət, nəticəni göstər.
Nəyi etmədiyini və nəyin yoxlanmadığını açıq yaz.
