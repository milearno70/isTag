import { LegalDraft } from "@/components/LegalDraft";

export const metadata = { title: "Məxfilik siyasəti (qaralama) — İS-TAG" };

export default function PrivacyPage() {
  return <LegalDraft title="Məxfilik siyasəti" sections={[
    ["Operator", "[Operatorun rəsmi adı, ünvanı və əlaqə e-poçtu əlavə edilməlidir]"],
    ["Hansı məlumatlar toplanır", "Telefon nömrəsi, ad, rezervasiya və gözləmə siyahısı məlumatları, rəylər, sevimlilər, bildiriş seçimləri və ödəniş əməliyyatlarının qeydləri."],
    ["Nə üçün istifadə olunur", "Hesaba giriş, rezervasiyanın idarə edilməsi, seçdiyiniz bildirişlərin göndərilməsi və ödənişlərin uçotu."],
    ["Kimlərlə paylaşılır", "Rezervasiya etdiyiniz məkanla, SMS və ödəniş provayderləri ilə. [Provayderlərin adları dəqiqləşdirilməlidir]"],
    ["Saxlama müddəti və hüquqlarınız", "[Saxlama müddəti, məlumata baxmaq, düzəltmək və silmək üçün müraciət qaydası müəyyən edilməlidir]"],
  ]} />;
}
