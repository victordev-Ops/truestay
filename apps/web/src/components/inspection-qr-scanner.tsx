"use client";
import { useEffect, useRef, useState } from "react";
import { BrowserQRCodeReader, type IScannerControls } from "@zxing/browser";

export function InspectionQrScanner({ onScan, onClose }: { onScan: (value: string) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let controls: IScannerControls | undefined;
    let active = true;
    const reader = new BrowserQRCodeReader();
    if (!videoRef.current) return;
    void reader.decodeFromVideoDevice(undefined, videoRef.current, (result, _error, nextControls) => {
      controls = nextControls ?? controls;
      if (result && active) {
        active = false;
        controls?.stop();
        onScan(result.getText());
      }
    }).then((value) => { controls = value; }).catch(() => setError("Camera access failed. Allow camera permission or enter the QR code manually."));
    return () => { active = false; controls?.stop(); };
  }, [onScan]);
  return <div className="inspection-qr-scanner" role="dialog" aria-modal="true" aria-label="Scan inspection QR">
    <div className="inspection-qr-scanner-card"><h3>Scan tenant inspection QR</h3><video ref={videoRef} muted playsInline className="inspection-qr-video" />
      {error && <p role="alert">{error}</p>}<button type="button" className="btn btn-secondary" onClick={onClose}>Close scanner</button>
    </div>
  </div>;
}
