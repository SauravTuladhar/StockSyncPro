import { useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader } from "@zxing/browser";
import type { IScannerControls } from "@zxing/browser";

interface Props {
  onDetect: (code: string) => void;
  onClose: () => void;
  /** If false (default), the scanner closes itself after the first successful scan. */
  continuous?: boolean;
}

export default function BarcodeScanner({ onDetect, onClose, continuous = false }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const lastScanRef = useRef<{ code: string; at: number } | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState<string>("");
  const [error, setError] = useState("");
  const [lastCode, setLastCode] = useState("");

  useEffect(() => {
    BrowserMultiFormatReader.listVideoInputDevices()
      .then((found) => {
        setDevices(found);
        const back = found.find((d) => /back|rear|environment/i.test(d.label));
        setDeviceId((back ?? found[found.length - 1])?.deviceId ?? "");
      })
      .catch(() => setError("No camera access. Check browser permissions."));
  }, []);

  useEffect(() => {
    if (!videoRef.current) return;
    const reader = new BrowserMultiFormatReader();
    let cancelled = false;

    reader
      .decodeFromVideoDevice(deviceId || undefined, videoRef.current, (result) => {
        if (cancelled || !result) return;
        const code = result.getText();
        const now = Date.now();
        const last = lastScanRef.current;
        if (last && last.code === code && now - last.at < 1500) return;
        lastScanRef.current = { code, at: now };
        setLastCode(code);
        onDetect(code);
        if (!continuous) {
          controlsRef.current?.stop();
          onClose();
        }
      })
      .then((controls) => {
        if (cancelled) controls.stop();
        else controlsRef.current = controls;
      })
      .catch(() => setError("Could not start camera. Check browser permissions."));

    return () => {
      cancelled = true;
      controlsRef.current?.stop();
      controlsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deviceId]);

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.75)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1000,
      }}
      onClick={onClose}
    >
      <div
        className="card"
        style={{ width: "min(480px, 92vw)", background: "#fff" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="inline" style={{ justifyContent: "space-between" }}>
          <h3 style={{ margin: 0 }}>Scan Barcode / QR</h3>
          <button type="button" className="secondary" onClick={onClose}>Close</button>
        </div>

        {devices.length > 1 && (
          <select value={deviceId} onChange={(e) => setDeviceId(e.target.value)} style={{ marginTop: "0.5rem", width: "100%" }}>
            {devices.map((d) => (
              <option key={d.deviceId} value={d.deviceId}>{d.label || "Camera"}</option>
            ))}
          </select>
        )}

        <video
          ref={videoRef}
          style={{ width: "100%", marginTop: "0.5rem", borderRadius: 6, background: "#000" }}
          muted
          playsInline
        />

        {error && <p className="error-text">{error}</p>}
        {!error && continuous && (
          <p style={{ fontSize: "0.85rem", color: "#555" }}>
            {lastCode ? `Last scanned: ${lastCode}` : "Point the camera at a barcode or QR code."}
          </p>
        )}
      </div>
    </div>
  );
}
