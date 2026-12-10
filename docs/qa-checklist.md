# Bug reporter-dən əvvəl yoxlama siyahısı

## Rezervasiya və ödəniş
- [ ] Eyni zal və tarixi iki brauzerdə eyni anda bron etmək: yalnız biri alınır
- [ ] Partner bloku ilə müştəri bronu eyni tarixdə toqquşmur
- [ ] Taymer bitəndə ödəniş mümkün deyil; səhifə yenilənəndə taymer sıfırlanmır
- [ ] "Ödə" düyməsinə iki dəfə basmaq iki ödəniş yaratmır
- [ ] Ödəniş ləğv edilib geri qayıdanda status düzgündür
- [ ] Hold bitəndən sonra gələn uğurlu ödəniş itmir (refund və ya admin bildirişi)

## Təhlükəsizlik
- [ ] URL-də başqasının bron/qəbz ID-si açılmır
- [ ] CUSTOMER partner və admin səhifəsinə və API-sinə girə bilmir
- [ ] Sorğuda qiyməti dəyişmək nəticəyə təsir etmir
- [ ] OTP: səhv kod limiti, bitmiş kod, tez-tez təkrar göndərmə

## Daxiletmə və hallar
- [ ] Keçmiş tarix, 0/mənfi/çox böyük qonaq sayı, tutumu aşan say
- [ ] Boş nəticə, server xətası, yavaş internet, offline
- [ ] Azərbaycan hərfləri (ə, ı, İ, ş, ç, ö, ü, ğ), çox uzun adlar
- [ ] Geri düyməsi və səhifə yeniləmə filtrləri və menyu seçimini itirmir

## Menyu və müqayisə
- [ ] Brauzerdəki yekun serverin yekunu ilə eynidir
- [ ] 4-cü məkan əlavə olunmur; silib yenisini əlavə etmək işləyir

## Görünüş
- [ ] 360, 768, 1440 px
- [ ] Yalnız klaviatura ilə əsas axın keçilir
- [ ] Chrome, Safari (iPhone), Firefox; konsolda xəta yoxdur
