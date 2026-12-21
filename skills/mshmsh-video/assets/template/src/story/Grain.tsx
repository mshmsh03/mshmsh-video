import type React from "react";
import { AbsoluteFill, useVideoConfig } from "remotion";
import { grainLayer } from "./grainLayer";

// Put it right after a full-frame gradient, before the scene's content, so the gradient
// survives the apps' compression without stripes (grainLayer.ts has the numbers):
//
//   <AbsoluteFill style={{ background: "radial-gradient(...)" }} />
//   <Grain />
//   ...the scene
export const Grain: React.FC<{
  readonly opacity?: number;
  readonly seed?: number;
}> = ({ opacity, seed }) => {
  const { width, height } = useVideoConfig();
  const layer = grainLayer(width, height, opacity, seed);
  return <AbsoluteFill style={{ ...layer.style, pointerEvents: "none" }} dangerouslySetInnerHTML={{ __html: layer.svg }} />;
};
