"use client";
// A signature drawn with a finger, a pen, a trackpad or a mouse. The page
// behind it does not scroll while a stroke is being made, and the drawing is
// handed back as a small PNG with a transparent background, so it prints on
// white whatever the screen's theme. Used by the client signing page and by
// the photographer's countersignature.

import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";

const EXPORT_WIDTH = 900;
const EXPORT_HEIGHT = 280;
const LINE_WIDTH = 5;

interface SignaturePadProps {
  /** Called with a PNG data URL after each stroke, and with null when cleared. */
  onChange: (png: string | null) => void;
  /** The stroke colour, dark enough to print. */
  ink: string;
  /** The pad's own background and border, so dark ink shows on any theme. */
  paper: string;
  border: string;
  label?: string;
}

function point(canvas: HTMLCanvasElement, event: PointerEvent<HTMLCanvasElement>): { x: number; y: number } {
  const box = canvas.getBoundingClientRect();
  return { x: ((event.clientX - box.left) / box.width) * canvas.width, y: ((event.clientY - box.top) / box.height) * canvas.height };
}

export function SignaturePad({ onChange, ink, paper, border, label = "Draw your signature" }: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [hasInk, setHasInk] = useState(false);

  useEffect(() => {
    const context = canvasRef.current?.getContext("2d");
    if (!context) return;
    context.lineWidth = LINE_WIDTH;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.strokeStyle = ink;
  }, [ink]);

  const start = useCallback((event: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    canvas.setPointerCapture(event.pointerId);
    drawing.current = true;
    const { x, y } = point(canvas, event);
    context.beginPath();
    context.moveTo(x, y);
    // A tap leaves a dot, so a dotted "i" or a full stop is not lost.
    context.lineTo(x + 0.1, y + 0.1);
    context.stroke();
  }, []);

  const move = useCallback((event: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!drawing.current || !canvas || !context) return;
    const { x, y } = point(canvas, event);
    context.lineTo(x, y);
    context.stroke();
  }, []);

  const end = useCallback(() => {
    if (!drawing.current || !canvasRef.current) return;
    drawing.current = false;
    setHasInk(true);
    onChange(canvasRef.current.toDataURL("image/png"));
  }, [onChange]);

  const clear = useCallback(() => {
    const canvas = canvasRef.current;
    canvas?.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
    setHasInk(false);
    onChange(null);
  }, [onChange]);

  return (
    <div>
      <canvas ref={canvasRef} width={EXPORT_WIDTH} height={EXPORT_HEIGHT} role="img" aria-label={label}
        onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
        style={{ width: "100%", aspectRatio: `${EXPORT_WIDTH} / ${EXPORT_HEIGHT}`, touchAction: "none", background: paper, border: `1px dashed ${border}`, borderRadius: 12, cursor: "crosshair", display: "block" }} />
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 6, fontSize: 12, color: border }}>
        <span>{hasInk ? "Signature captured" : label}</span>
        <button type="button" onClick={clear} disabled={!hasInk} style={{ textDecoration: "underline", opacity: hasInk ? 1 : 0.4, color: "inherit" }}>Clear</button>
      </div>
    </div>
  );
}
