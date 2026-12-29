import { drawPixels } from "@/lib/asciiFont";

const PIXEL = 3;

/** A page's name on one line in the wordmark's letters, drawn solid because # is unreadable this small. */
const PixelTitle = ({ text }: { text: string }) => {
  const rows = drawPixels(text.toLowerCase().replace(/[^a-z0-9 .:&]/g, ""));
  const width = rows[0].length;
  const path = rows
    .flatMap((row, y) => [...row.matchAll(/#+/g)].map((run) => `M${run.index} ${y}h${run[0].length}v1h-${run[0].length}z`))
    .join("");
  return (
    <h1 aria-label={text}>
      <svg
        aria-hidden
        viewBox={`0 0 ${width} ${rows.length}`}
        width={width * PIXEL}
        height={rows.length * PIXEL}
        shapeRendering="crispEdges"
        fill="currentColor"
        className="h-auto max-w-full"
      >
        <path d={path} />
      </svg>
    </h1>
  );
};

export default PixelTitle;
