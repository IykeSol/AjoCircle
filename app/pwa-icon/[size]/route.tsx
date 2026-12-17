import { ImageResponse } from "next/og";

// The Turnpot mark: seats around a pot, one seat glowing for "your turn".
export async function GET(_req: Request, { params }: { params: Promise<{ size: string }> }) {
  const { size: raw } = await params;
  const size = raw === "192" ? 192 : raw === "180" ? 180 : 512;
  const r = size * 0.3;
  const seats = 8;
  const dot = size * 0.075;
  return new ImageResponse(
    (
      <div style={{ width: size, height: size, background: "#161f48", display: "flex", position: "relative" }}>
        {Array.from({ length: seats }).map((_, i) => {
          const a = (-90 + (360 * i) / seats) * (Math.PI / 180);
          const x = size / 2 + Math.cos(a) * r - dot / 2;
          const y = size / 2 + Math.sin(a) * r - dot / 2;
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left: x,
                top: y,
                width: dot,
                height: dot,
                borderRadius: dot,
                background: i === 0 ? "#d9541e" : "#fffaf1",
              }}
            />
          );
        })}
        <div
          style={{
            position: "absolute",
            left: size / 2 - size * 0.1,
            top: size / 2 - size * 0.1,
            width: size * 0.2,
            height: size * 0.2,
            borderRadius: size,
            background: "#fffaf1",
          }}
        />
      </div>
    ),
    { width: size, height: size },
  );
}
