"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type DetectedBarcode = { rawValue: string };
type BarcodeDetectorLike = {
  detect(source: HTMLVideoElement): Promise<DetectedBarcode[]>;
};
type BarcodeDetectorConstructor = new (options: { formats: string[] }) => BarcodeDetectorLike;
type WindowWithBarcodeDetector = Window & { BarcodeDetector?: BarcodeDetectorConstructor };

type QRCodeScannerProps = {
  onDetected: (token: string) => void;
};

export function QRCodeScanner({ onDetected }: QRCodeScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const frameRef = useRef<number | null>(null);
  const scanningRef = useRef(false);
  const onDetectedRef = useRef(onDetected);
  const [supported, setSupported] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  onDetectedRef.current = onDetected;

  const releaseCamera = useCallback((updateState = true) => {
    scanningRef.current = false;
    if (frameRef.current !== null) {
      window.cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    if (updateState) setScanning(false);
  }, []);

  useEffect(() => {
    const detector = (window as WindowWithBarcodeDetector).BarcodeDetector;
    setSupported(Boolean(detector && navigator.mediaDevices?.getUserMedia));
    return () => releaseCamera(false);
  }, [releaseCamera]);

  async function startCamera() {
    setError("");
    setStatus("");
    const Detector = (window as WindowWithBarcodeDetector).BarcodeDetector;
    if (!Detector || !navigator.mediaDevices?.getUserMedia) {
      setSupported(false);
      setError("Bu brauzer QR kamera skanını dəstəkləmir. Tokeni aşağıdakı sahəyə əl ilə daxil edin.");
      return;
    }

    try {
      const detector = new Detector({ formats: ["qr_code"] });
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" } },
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) throw new Error("Kamera görüntüsü hazırlana bilmədi.");
      video.srcObject = stream;
      await video.play();
      scanningRef.current = true;
      setScanning(true);
      setStatus("QR kod kamerada axtarılır. Kodu çərçivəyə yerləşdirin.");

      const scanFrame = async () => {
        if (!scanningRef.current || !videoRef.current) return;
        try {
          const results = await detector.detect(videoRef.current);
          const match = results.find((result) => /^[a-f0-9]{64}$/i.test(result.rawValue.trim()));
          if (match) {
            const token = match.rawValue.trim();
            releaseCamera();
            setStatus("QR token oxundu. Check-in üçün düyməni təsdiqləyin.");
            onDetectedRef.current(token);
            return;
          }
        } catch {
          // Camera frames can be temporarily unavailable while the browser initializes autofocus.
        }
        if (scanningRef.current) frameRef.current = window.requestAnimationFrame(() => void scanFrame());
      };
      frameRef.current = window.requestAnimationFrame(() => void scanFrame());
    } catch {
      releaseCamera();
      setError("Kameraya giriş mümkün olmadı. Kamera icazəsini yoxlayın və ya tokeni əl ilə daxil edin.");
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 p-3 dark:border-slate-700" aria-label="QR kamera skaneri">
      <div className="flex flex-wrap items-center gap-2">
        {supported && !scanning && (
          <button type="button" onClick={() => void startCamera()} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold dark:border-slate-600">
            Kamera ilə QR skan et
          </button>
        )}
        {scanning && (
          <button type="button" onClick={() => { releaseCamera(); setStatus("Kamera dayandırıldı."); }} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold dark:border-slate-600">
            Kameranı dayandır
          </button>
        )}
        {!supported && <p className="text-xs text-slate-500">Kamera skanı dəstəklənmədikdə tokeni əl ilə daxil edin.</p>}
      </div>
      <video
        ref={videoRef}
        muted
        playsInline
        autoPlay
        aria-label="Rezervasiya QR kodunu kamerada göstərin"
        className={scanning ? "mt-3 max-h-64 w-full rounded-lg bg-black object-contain" : "hidden"}
      />
      {status && <p role="status" aria-live="polite" className="mt-2 text-xs text-emerald-700 dark:text-emerald-300">{status}</p>}
      {error && <p role="alert" className="mt-2 text-xs text-rose-700 dark:text-rose-300">{error}</p>}
    </section>
  );
}
