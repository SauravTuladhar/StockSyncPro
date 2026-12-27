import { useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader } from "@zxing/browser";
import type { IScannerControls } from "@zxing/browser";
import { BarcodeFormat, DecodeHintType } from "@zxing/library";

interface Props {
  onDetect: (code: string) => void;
  onClose: () => void;
  /** If false (default), the scanner closes itself after the first successful scan. */
  continuous?: boolean;
}

// Retail products only ever use these - restricting formats (instead of the ~15 the
// library tries by default) cuts the per-frame decode work and, more importantly, the
// number of failed-format exceptions thrown on every frame with no code in view (see
// suppressZxingReaderNoise below).
const hints = new Map([
  [
    DecodeHintType.POSSIBLE_FORMATS,
    [
      BarcodeFormat.QR_CODE,
      BarcodeFormat.EAN_13,
      BarcodeFormat.EAN_8,
      BarcodeFormat.UPC_A,
      BarcodeFormat.UPC_E,
      BarcodeFormat.CODE_128,
      BarcodeFormat.CODE_39,
      BarcodeFormat.ITF,
      BarcodeFormat.CODABAR,
    ],
  ],
]);

// @zxing/library@0.23's MultiFormatReader.decodeInternal only swallows exceptions that are
// `instanceof ReaderException` - but NotFoundException (thrown by every single reader for
// every single frame that doesn't contain *that* reader's format, i.e. almost every frame
// during continuous scanning) extends Exception directly, not ReaderException. So it falls
// through to `console.warn(..., ex)` instead of being silently skipped - a confirmed bug in
// the library (verified by reading its source), not something our code can pass a flag to
// fix. Left unpatched this floods devtools with a full exception + stack trace per reader per
// frame (worse on continuous POS scanning), which is at minimum a severe perf/battery drain on
// mobile and at worst makes the preview janky enough to look broken. We filter out only this
// exact known-benign message while a scanner is mounted; everything else still logs normally.
const ZXING_NOISE_PREFIX = "MultiFormatReader: non-ReaderException from reader:";
function suppressZxingReaderNoise() {
  const original = console.warn;
  console.warn = (...args: unknown[]) => {
    if (typeof args[0] === "string" && args[0].startsWith(ZXING_NOISE_PREFIX)) return;
    original(...args);
  };
  return () => {
    console.warn = original;
  };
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
    const restoreConsoleWarn = suppressZxingReaderNoise();
    const reader = new BrowserMultiFormatReader(hints);
    let cancelled = false;

    reader
      .decodeFromVideoDevice(deviceId || undefined, videoRef.current, (result) => {
        if (cancelled || !result) return;
        const code = result.getText().trim();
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
      restoreConsoleWarn();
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
