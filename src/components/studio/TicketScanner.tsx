import { useEffect, useId, useRef, useState } from "react";
import { Check, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface ScanResult { ok: boolean; text: string }

/** Keeps the camera on and reads one ticket after another. `onScan` says what each ticket meant. */
export function TicketScanner({ onScan, onClose }: { onScan: (raw: string) => Promise<ScanResult>; onClose: () => void }) {
  const boxId = `scan-${useId().replace(/[^a-z0-9]/gi, "")}`;
  const [state, setState] = useState<"starting" | "on" | "failed">("starting");
  const [result, setResult] = useState<ScanResult | null>(null);
  const scan = useRef(onScan);
  scan.current = onScan;

  useEffect(() => {
    let closed = false;
    let busy = false;
    let last = { raw: "", at: 0 };
    let stop: (() => Promise<void>) | null = null;
    const read = async (raw: string) => {
      // The camera reads the same ticket many times while it is held up.
      if (closed || busy || (raw === last.raw && Date.now() - last.at < 4000)) { if (raw === last.raw) last.at = Date.now(); return; }
      busy = true;
      const r = await scan.current(raw);
      last = { raw, at: Date.now() };
      busy = false;
      if (closed) return;
      setResult(r);
      navigator.vibrate?.(r.ok ? 80 : [60, 60, 60]);
    };
    const started = (async () => {
      const { Html5Qrcode } = await import("html5-qrcode");
      if (closed) return;
      const camera = new Html5Qrcode(boxId);
      await camera.start({ facingMode: "environment" }, { fps: 10, aspectRatio: 1, qrbox: (w, h) => { const s = Math.floor(Math.min(w, h) * 0.75); return { width: s, height: s }; } }, (raw) => void read(raw), () => { /* a frame without a code */ });
      stop = async () => { await camera.stop(); camera.clear(); };
      if (!closed) setState("on");
    })().catch(() => { if (!closed) setState("failed"); });
    return () => {
      closed = true;
      // The camera may still be starting, so it is switched off once it has.
      void started.then(() => stop?.()).catch(() => { /* already off */ });
    };
  }, [boxId]);

  return (
    <div className="space-y-3 rounded-2xl border border-border p-3">
      <div className={`relative mx-auto w-full max-w-xs overflow-hidden rounded-xl bg-secondary/60 ${state === "on" ? "" : "aspect-square"}`}>
        <div id={boxId} />
        {state === "starting" && <Loader2 className="absolute left-1/2 top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 animate-spin text-muted-foreground" />}
        {state === "failed" && <p className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm">The camera didn't start. Allow camera access in your browser, or tick people off below.</p>}
      </div>
      <div className="flex items-center justify-between gap-3">
        <p role="status" className={`flex min-w-0 items-center gap-2 text-sm ${result ? (result.ok ? "font-medium text-success" : "font-medium text-destructive") : "text-muted-foreground"}`}>
          {result && (result.ok ? <Check className="h-4 w-4 shrink-0" /> : <X className="h-4 w-4 shrink-0" />)}{result?.text ?? "Hold a client's ticket up to the camera."}
        </p>
        <Button type="button" size="sm" variant="outline" className="shrink-0 rounded-lg" onClick={onClose}>Close camera</Button>
      </div>
    </div>
  );
}
