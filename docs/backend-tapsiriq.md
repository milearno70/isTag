# Backend tapşırığı

Salam! Mən frontendi (`apps/web`), sən backendi (`apps/api`) yazırsan.
Ortaq nöqtəmiz `docs/openapi.yaml`-dır. Əvvəl onu birlikdə oxuyub razılaşaq.

**Təklif olunan stek:** NestJS, PostgreSQL, Prisma. Tapşırıq sənədinin gördüyümüz səhifəsində
backend steki yoxdur. Başqa steki yaxşı bilirsənsə, de, `backend.instructions.md`-ni dəyişək.

## Sıra (VS Code Copilot Chat-də)
1. `/be-1-skelet`: layihə, baza, migration, seed
2. `/be-2-auth`: SMS OTP, sessiya, rollar
3. `/be-3-kataloq`: məkanlar, menyu, qiymət
4. `/be-4-rezervasiya`: 15 dəq hold, beh, webhook, PDF qəbz
5. `/be-5-partner-admin`: partner və admin API

## Mənə lazım olanlar
- Hər mərhələ bitəndə lokal işləyən API (`docker compose up` və bir əmr).
- Seed istifadəçiləri: hər roldan biri, development üçün sabit OTP (yalnız development-də).
- Müqavilədə dəyişiklik ayrıca PR ilə, mən təsdiqləyəndən sonra.

## Hazır sayılır, əgər
- Cavablar `openapi.yaml`-a uyğundur və testlər keçir.
- Eyni tarixə paralel sorğular ikiqat rezervasiya yaratmır.
- Heç kim başqasının bronunu və ya məkanını görə bilmir.
- `docs/qa-checklist.md`-dəki backend bəndləri yoxlanıb.
