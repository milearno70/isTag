# İS-TAG

## İşə salmaq (Node.js 22 və ya yeni LTS lazımdır)
    cd apps/web
    npm install
    npm run dev
Sayt: http://localhost:3000 (saxta API özü işə düşür, port 4010).

## Başlamaq
1. VS Code-da bu qovluğu (repo kökünü) açın. `.github` qaydaları kökdən oxunur.
2. İkiniz `docs/openapi.yaml`-ı oxuyub razılaşın. `docs/aciq-suallar.md`-ni rəhbərə göndərin.
3. Copilot Chat-də Agent rejimində `/fe-2-vitrin` (backend: `/be-1-skelet`) yazın.
4. Planı oxuyun, sonra təsdiqləyin. Bir prompt = bir branch = bir PR.
5. Commit-dən əvvəl yeni söhbətdə `/review`, sonra özünüz brauzerdə yoxlayın.

## Backend hazır olmadan
`apps/web/mock/server.mjs` yalnız məkan siyahısı və profilini qaytarır. Yeni səhifə yazanda
ora `openapi.yaml`-a uyğun cavab əlavə edin. Backend hazır olanda `apps/web/.env.local`-da
`API_URL` yazın və `npm run dev:web` işlədin.

## Git
- `main`-ə birbaşa push yoxdur. Branch: `fe/...`, `be/...`.
- PR-ı digəriniz oxuyur.
- `.env` commit edilmir.
