import Link from "next/link";

export function BrandLogo() {
  return (
    <Link href="/" className="inline-flex flex-col items-center gap-0.5 select-none group">
      <svg width="34" height="32" viewBox="0 0 40 38" fill="none" aria-hidden="true" className="transition-transform group-hover:scale-105">
        <path
          d="M20 3C13.37 3 8 8.2 8 14.6C8 22.8 18.2 33.4 19.3 34.5C19.7 34.9 20.3 34.9 20.7 34.5C21.8 33.4 32 22.8 32 14.6C32 8.2 26.63 3 20 3Z"
          fill="#153375"
        />
        <path
          d="M20 5.5C14.8 5.5 10.6 9.55 10.6 14.55C10.6 21 18.4 29.7 20 31.4C21.6 29.7 29.4 21 29.4 14.55C29.4 9.55 25.2 5.5 20 5.5Z"
          stroke="#F2B84B"
          strokeWidth="1.8"
        />
        <path
          d="M15.5 15.5L17.5 11.5L20 14L22.5 11.5L24.5 15.5H15.5Z"
          fill="#F2B84B"
        />
        <circle cx="20" cy="18.2" r="2.1" fill="#F2B84B" />
        <path d="M9 7.5L11.2 9.2M31 7.5L28.8 9.2M20 0.8V2.5" stroke="#F2B84B" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
      <span className="text-[11px] font-extrabold tracking-tight text-[#0F172A] dark:text-white leading-none">
        İS-TAG
      </span>
    </Link>
  );
}
