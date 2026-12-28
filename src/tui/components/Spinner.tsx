/** @jsxImportSource @opentui/react */
import React, { useEffect, useState } from "react";

const FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"] as const;

export function Spinner({ label }: { label: string }) {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 80);
    return () => clearInterval(id);
  }, []);

  const frame = FRAMES[tick % FRAMES.length]!;
  return (
    <text fg="#F4D03F">
      {frame} {label}
    </text>
  );
}
