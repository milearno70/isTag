import { FilterForm } from "@/components/FilterForm";

export const dynamic = "force-dynamic";

export default function Home() {
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold">Tədbiriniz üçün məkan tapın</h1>
      <p className="text-slate-600">Şadlıq sarayı, restoran və lounge: tarix və qonaq sayına görə axtarın.</p>
      <FilterForm />
    </div>
  );
}
