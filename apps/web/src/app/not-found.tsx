import Link from "next/link";

export default function NotFound() {
  return <p>Səhifə tapılmadı. <Link href="/venues" className="underline">Məkanlara qayıt</Link></p>;
}
