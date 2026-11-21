import { useRef, type ReactNode } from "react";
import { focusMotionQuiet as motionQuiet } from "./focus-motion";
export function TiltPreview({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div
      className="learning-preview-tilt"
      ref={ref}
      onPointerMove={(e) => {
        if (
          e.pointerType !== "mouse" ||
          motionQuiet() ||
          !matchMedia("(hover:hover) and (pointer:fine)").matches
        )
          return;
        const r = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.transform = `perspective(1000px) rotateX(${(-(e.clientY - r.top - r.height / 2) / r.height) * 8}deg) rotateY(${((e.clientX - r.left - r.width / 2) / r.width) * 8}deg)`;
      }}
      onPointerLeave={() => {
        if (ref.current) ref.current.style.transform = "none";
      }}
    >
      {children}
    </div>
  );
}
