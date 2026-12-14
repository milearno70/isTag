"use client";

import { useEffect, useState } from "react";
import { formatCountdown, getRemainingSeconds } from "@/lib/reservation";

interface HoldCountdownProps {
  expiresAt?: string;
  onExpire?: () => void;
}

export function HoldCountdown({ expiresAt, onExpire }: HoldCountdownProps) {
  const [seconds, setSeconds] = useState<number>(() => getRemainingSeconds(expiresAt));

  useEffect(() => {
    const sync = () => {
      const next = getRemainingSeconds(expiresAt);
      setSeconds(next);
      if (next <= 0) {
        onExpire?.();
      }
    };
    sync();
    const id = setInterval(sync, 1000);
    return () => clearInterval(id);
  }, [expiresAt, onExpire]);

  return (
    <span
      className={`font-mono font-bold tabular-nums ${
        seconds <= 60 ? "text-rose-600" : "text-[#153375] dark:text-[#F2B84B]"
      }`}
    >
      {formatCountdown(seconds)}
    </span>
  );
}
