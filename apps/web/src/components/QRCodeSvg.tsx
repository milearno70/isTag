"use client";

import { useMemo } from "react";
import { qrcodegen } from "@/lib/qrcodegen";

type QRCodeSvgProps = {
  value: string;
  label?: string;
  size?: number;
};

export function QRCodeSvg({ value, label = "QR code", size = 192 }: QRCodeSvgProps) {
  const qr = useMemo(
    () => qrcodegen.QrCode.encodeText(value, qrcodegen.QrCode.Ecc.MEDIUM),
    [value],
  );
  const path = useMemo(() => {
    const modules: string[] = [];
    for (let y = 0; y < qr.size; y += 1) {
      for (let x = 0; x < qr.size; x += 1) {
        if (qr.getModule(x, y)) modules.push("M" + (x + 4) + " " + (y + 4) + "h1v1h-1z");
      }
    }
    return modules.join("");
  }, [qr]);
  const viewBoxSize = qr.size + 8;

  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={"0 0 " + viewBoxSize + " " + viewBoxSize}
      width={size}
      height={size}
      shapeRendering="crispEdges"
      className="block h-auto max-w-full rounded-lg bg-white p-2"
    >
      <rect width={viewBoxSize} height={viewBoxSize} fill="#fff" />
      <path d={path} fill="#111827" />
    </svg>
  );
}
