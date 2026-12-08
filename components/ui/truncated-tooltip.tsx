"use client";

import React, { useRef, useState, useEffect } from "react";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";

export function TruncatedTooltip({ text, className }: { text: string; className?: string }) {
  const textRef = useRef<HTMLParagraphElement>(null);
  const [isTruncated, setIsTruncated] = useState(false);

  useEffect(() => {
    const el = textRef.current;
    if (!el) return;

    const checkTruncation = () => {
      // In many browsers, scrollWidth is exactly clientWidth when text is just barely fitting,
      // but if it overflows and gets ellipsis, scrollWidth > clientWidth.
      setIsTruncated(el.scrollWidth > el.clientWidth);
    };

    // Small delay to allow layout to settle
    const timer = setTimeout(checkTruncation, 50);
    window.addEventListener("resize", checkTruncation);

    return () => {
      clearTimeout(timer);
      window.removeEventListener("resize", checkTruncation);
    };
  }, [text]);

  return (
    <p ref={textRef} className={className} title={isTruncated ? text : undefined}>
      {text}
    </p>
  );
}
