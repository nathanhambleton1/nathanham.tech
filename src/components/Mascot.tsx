import { useEffect, useRef, type RefObject } from "react";
import type { MonthTheme } from "@/lib/months";
import { Dog, type World } from "@/mascot/brain";

// The golden retriever who lives above the menu. His canvas covers the whole
// page so he and his toy can go anywhere on it, but `yard` (the area above the
// menu) is home. He can be petted, booped and played fetch with. How he looks,
// moves and thinks is in src/mascot.

/** Fingers are less exact than a mouse, so they can grab the toy from further away. */
const TOUCH_SLOP = 28;

interface Props {
  theme: MonthTheme;
  yard: RefObject<HTMLElement>;
}

const Mascot = ({ theme, yard }: Props) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dogRef = useRef<Dog | null>(null);
  const redraw = useRef(() => {});
  const themeRef = useRef(theme);

  useEffect(() => {
    themeRef.current = theme;
    dogRef.current?.setTheme(theme);
    redraw.current();
  }, [theme]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const home = yard.current;
    const page = canvas?.parentElement;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !home || !page || !ctx) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const draw = () => {
      const ratio = window.devicePixelRatio || 1;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      dogRef.current?.draw(ctx);
    };
    redraw.current = draw;

    const measure = () => {
      const box = canvas.getBoundingClientRect();
      const area = home.getBoundingClientRect();
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.round(box.width * ratio);
      canvas.height = Math.round(box.height * ratio);
      const floor = area.bottom - box.top;
      const world: World = {
        width: box.width,
        height: box.height,
        // The floor is one 16px line of text just below the yard.
        ground: floor + 7,
        line: floor + 13.8,
        left: area.left - box.left,
        right: area.right - box.left,
        scale: area.width < 480 ? 0.92 : 1.1,
      };
      if (dogRef.current) {
        dogRef.current.resize(world);
      } else {
        dogRef.current = new Dog(world, themeRef.current);
        if (still) dogRef.current.settle();
      }
      draw();
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(canvas);
    observer.observe(home);
    if (still) return () => observer.disconnect();

    let frame = 0;
    let last = performance.now();
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      // Small fixed steps keep the physics steady after a slow frame.
      let left = Math.min(0.1, (now - last) / 1000);
      last = now;
      while (left > 0) {
        dogRef.current?.update(Math.min(left, 1 / 60));
        left -= 1 / 60;
      }
      draw();
    };
    frame = requestAnimationFrame(loop);

    const local = (event: { clientX: number; clientY: number }) => {
      const box = canvas.getBoundingClientRect();
      return [event.clientX - box.left, event.clientY - box.top] as const;
    };

    let moved = performance.now();
    let swallow = false;
    const onMove = (event: PointerEvent) => {
      const dog = dogRef.current;
      if (!dog) return;
      const [x, y] = local(event);
      dog.movePointer(x, y, Math.max(0.004, (event.timeStamp - moved) / 1000));
      moved = event.timeStamp;
      const target = dog.hit(x, y);
      page.style.cursor = dog.holding ? "grabbing" : target === "toy" ? "grab" : target === "dog" ? "pointer" : "";
    };
    const onDown = (event: PointerEvent) => {
      const dog = dogRef.current;
      swallow = false;
      if (event.button !== 0 || !dog) return;
      const [x, y] = local(event);
      const link = (event.target as Element).closest("a, button");
      const slop = event.pointerType === "touch" && !link ? TOUCH_SLOP : undefined;
      const target = dog.hit(x, y, slop);
      if (link && target !== "toy") return;
      if (!target && y > dog.floorY) return;
      event.preventDefault();
      moved = event.timeStamp;
      dog.press(x, y, slop);
      if (dog.holding) {
        // While he's being teased, links and months shouldn't react to the drag.
        page.dataset.dragging = "";
        swallow = true;
      }
    };
    const onUp = () => {
      dogRef.current?.release();
      delete page.dataset.dragging;
      page.style.cursor = "";
    };
    const onClick = (event: MouseEvent) => {
      if (!swallow) return;
      swallow = false;
      event.preventDefault();
      event.stopPropagation();
    };
    const onLeave = () => {
      dogRef.current?.losePointer();
      delete page.dataset.dragging;
    };
    // On touch screens, a drag that starts on the dog or his toy shouldn't scroll the page.
    // pointerdown comes first, so the toy may already be held, and hit() only finds a free one.
    const onTouch = (event: TouchEvent) => {
      const dog = dogRef.current;
      if (dog?.holding || dog?.hit(...local(event.touches[0]))) event.preventDefault();
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    document.documentElement.addEventListener("pointerleave", onLeave);
    page.addEventListener("pointerdown", onDown);
    page.addEventListener("click", onClick, true);
    page.addEventListener("touchstart", onTouch, { passive: false });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      page.removeEventListener("pointerdown", onDown);
      page.removeEventListener("click", onClick, true);
      page.removeEventListener("touchstart", onTouch);
    };
  }, [yard]);

  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label={`A golden retriever with ${theme.outfit}`}
      className="pointer-events-none absolute inset-0 z-10 h-full w-full"
    />
  );
};

export default Mascot;
