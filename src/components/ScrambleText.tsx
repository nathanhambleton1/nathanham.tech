import { useEffect, useState } from "react";

const NOISE = ".:-=+*#%@";

/** Text that resolves out of static, left to right, each time `active` turns on. */
const ScrambleText = ({ text, active }: { text: string; active: boolean }) => {
  const [settled, setSettled] = useState(text.length);

  useEffect(() => {
    if (!active || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let count = 0;
    setSettled(0);
    const timer = setInterval(() => {
      count += 1;
      setSettled(count);
      if (count >= text.length) clearInterval(timer);
    }, 35);
    return () => {
      clearInterval(timer);
      setSettled(text.length);
    };
  }, [active, text]);

  const shown = [...text]
    .map((ch, i) => (i < settled || ch === " " ? ch : NOISE[Math.floor(Math.random() * NOISE.length)]))
    .join("");

  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden>{shown}</span>
    </>
  );
};

export default ScrambleText;
