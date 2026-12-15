# ShopApp (shop-app/)

Təmiz HTML5, CSS3 və Vanilla JavaScript ilə yazılmış onlayn mağaza. Verilənlər brauzerin LocalStorage yaddaşında saxlanılır. Next.js hissəsindən (`apps/web`) tam ayrıdır.

## İşə salmaq
`shop-app/index.html` faylını brauzerdə açın (server lazım deyil).

Demo admin: `admin@shop.az` / `admin123`

## LocalStorage açarları
`users`, `currentUser`, `products`, `cart` (+ `messages`, əlaqə formu üçün). İlk açılışda 8 nümunə məhsul və demo admin avtomatik yaradılır.

## Quruluş
- `*.html`: index, shop, product-detail, cart, login, register, contact, admin
- `css/style.css`: bütün rəng, radius və kölgələr `:root` dəyişənlərindədir
- `js/storage.js` verilənlər, `js/auth.js` giriş/qeydiyyat, `js/cart.js` səbət, `js/ui.js` toast, modal, navbar, footer; qalan fayllar səhifələrə aiddir

Qeyd: şifrələr LocalStorage-da açıq saxlanılır (tələbə/demo layihə üçün). Real istifadədə server tərəfində hash lazımdır.
