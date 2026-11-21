import { useLayoutEffect, useRef, type ReactNode } from "react";
import { focusMotionQuiet } from "./focus-motion";
export function DataValue({ value }: { value: ReactNode }) {
  const ref = useRef<HTMLElement>(null),
    previous = useRef(value);
  useLayoutEffect(() => {
    if (previous.current !== value && !focusMotionQuiet()) {
      ref.current?.getAnimations().forEach((animation) => animation.cancel());
      ref.current?.animate(
        [
          { transform: "translateY(2px)", color: "var(--accent)" },
          { transform: "none", color: "var(--text)" },
        ],
        { duration: 230 },
      );
    }
    previous.current = value;
    return () =>
      ref.current?.getAnimations().forEach((animation) => animation.cancel());
  }, [value]);
  return <strong ref={ref}>{value}</strong>;
}
