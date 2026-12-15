# Bug reporter-dən əvvəl yoxlama siyahısı

## Rezervasiya və ödəniş
- [x] Eyni zal və tarixi iki brauzerdə eyni anda bron etmək: yalnız biri alınır
- [x] Partner bloku ilə müştəri bronu eyni tarixdə toqquşmur
- [x] Taymer bitəndə ödəniş mümkün deyil; səhifə yenilənəndə taymer sıfırlanmır
- [x] "Ödə" düyməsinə iki dəfə basmaq iki ödəniş yaratmır
- [x] Ödəniş ləğv edilib geri qayıdanda status düzgündür
- [x] Hold bitəndən sonra gələn uğurlu ödəniş itmir (refund və ya admin bildirişi)

## Təhlükəsizlik
- [x] URL-də başqasının bron/qəbz ID-si açılmır
- [x] CUSTOMER partner və admin səhifəsinə və API-sinə girə bilmir
- [x] Sorğuda qiyməti dəyişmək nəticəyə təsir etmir
- [x] OTP: səhv kod limiti, bitmiş kod, tez-tez təkrar göndərmə

## Daxiletmə və hallar
- [x] Keçmiş tarix, 0/mənfi/çox böyük qonaq sayı, tutumu aşan say
- [ ] Boş nəticə, server xətası, yavaş internet, offline
- [x] Azərbaycan hərfləri (ə, ı, İ, ş, ç, ö, ü, ğ), çox uzun adlar
- [ ] Geri düyməsi və səhifə yeniləmə filtrləri və menyu seçimini itirmir

## Menyu və müqayisə
- [x] Brauzerdəki yekun serverin yekunu ilə eynidir
- [x] 4-cü məkan əlavə olunmur; silib yenisini əlavə etmək işləyir

## Görünüş
- [ ] 360, 768, 1440 px
- [ ] Yalnız klaviatura ilə əsas axın keçilir
- [ ] Chrome, Safari (iPhone), Firefox; konsolda xəta yoxdur
