import type React from "react";
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { useLayout } from "../layout";
import { colors, headingFont, monoFont } from "../theme";

type CounterProps = {
  // Seconds into the scene when it starts counting.
  readonly at: number;
  readonly value: number;
  // Shown instead of the number once it lands, e.g. "∞".
  readonly finalText?: string;
  readonly suffix?: string;
  readonly label: string;
  readonly style?: React.CSSProperties;
};

export const Counter: React.FC<CounterProps> = ({
  at,
  value,
  finalText,
  suffix = "",
  label,
  style,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  // Never under the smallest text to read (layout.ts: 50 px on a 1920 x 1080 video).
  const { minText } = useLayout();
  const start = at * fps;
  const progress = interpolate(frame, [start, start + 0.9 * fps], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });
  const landed = progress >= 1;

  return (
    <div
      style={{
        opacity: interpolate(frame, [start - 4, start + 4], [0, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        }),
        translate: interpolate(
          frame,
          [start - 4, start + 12],
          ["0px 40px", "0px 0px"],
          {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
            easing: Easing.bezier(0.16, 1, 0.3, 1),
          },
        ),
        ...style,
      }}
    >
      <div
        style={{
          fontFamily: finalText && landed ? monoFont : headingFont,
          fontSize: 150,
          fontWeight: 700,
          lineHeight: 1,
          // Equal-width digits, so the number doesn't jitter while it counts.
          fontVariantNumeric: "tabular-nums",
          color: colors.accent,
          // The mono ∞ is drawn small; bring it up to the digits' size.
          scale: finalText && landed ? 1.6 : 1,
          transformOrigin: "left center",
        }}
      >
        {finalText && landed
          ? finalText
          : `${Math.round(value * progress)}${suffix}`}
      </div>
      <div
        style={{
          marginTop: 14,
          fontFamily: headingFont,
          fontSize: Math.max(44, minText),
          fontWeight: 500,
          lineHeight: 1.2,
          color: colors.text,
        }}
      >
        {label}
      </div>
    </div>
  );
};
