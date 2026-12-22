import { LegalDraft } from "@/components/LegalDraft";

export const metadata = { title: "İstifadə şərtləri (qaralama) — İS-TAG" };

export default function TermsPage() {
  return <LegalDraft title="İstifadə şərtləri" sections={[
    ["Operator", "[Operatorun rəsmi adı və əlaqə məlumatları əlavə edilməlidir]"],
    ["Xidmət", "İS-TAG məkanları tapmaq və rezervasiya etmək üçün platformadır."],
    ["Rezervasiya", "İstifadəçi düzgün məlumat verməlidir. Ləğv müddəti məkanın rezervasiya qaydalarından asılıdır."],
    ["Depozit və geri qaytarma", "[Depozit, geri qaytarma və gəlməmə qaydaları müəyyən edilməlidir]"],
    ["Məsuliyyət və mübahisələr", "[Tərəflərin məsuliyyəti və tətbiq olunan qanunvericilik hüquqşünasla dəqiqləşdirilməlidir]"],
  ]} />;
}
