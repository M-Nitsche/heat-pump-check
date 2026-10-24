import { useEffect, useRef } from "react";
import type { AnimationItem } from "lottie-web";
import type { AgentState } from "../../chat/useConversation";

// The chat's heat pump buddy: one Lottie file (mascot.json, built by scripts/make-mascot.py)
// with a looping segment per mood. The player and the drawing load lazily with the chat.

const SEGMENTS = { idle: [0, 90], listening: [90, 150], thinking: [150, 210], speaking: [210, 246] } satisfies Record<string, [number, number]>;
export type Mood = keyof typeof SEGMENTS;
/** A telling still frame per mood, for people who prefer reduced motion. */
const STILL: Record<Mood, number> = { idle: 0, listening: 106, thinking: 190, speaking: 216 };

export function moodOf(state: AgentState | null): Mood {
  if (state === "listening" || state === "speaking") return state;
  if (state === "thinking" || state === "initializing") return "thinking";
  return "idle";
}

const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

function show(a: AnimationItem, mood: Mood) {
  if (reducedMotion()) {
    a.resetSegments(true);
    a.goToAndStop(STILL[mood], true);
  } else {
    a.playSegments(SEGMENTS[mood], true);
  }
}

/** Decorative: the state is always also said in text next to it. Without `width`, CSS sizes it (the height follows). */
export function Mascot({ mood, width, className }: { mood: Mood; width?: number; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const anim = useRef<AnimationItem | null>(null);
  const current = useRef(mood);
  current.current = mood;

  useEffect(() => {
    let cancelled = false;
    Promise.all([import("lottie-web/build/player/lottie_light"), import("./mascot.json")]).then(([lottie, data]) => {
      if (cancelled || !box.current) return;
      const a = lottie.default.loadAnimation({ container: box.current, renderer: "svg", loop: true, autoplay: false, animationData: data.default });
      a.setSubframe(false);
      anim.current = a;
      show(a, current.current);
    });
    return () => {
      cancelled = true;
      anim.current?.destroy();
      anim.current = null;
    };
  }, []);

  useEffect(() => {
    if (anim.current) show(anim.current, mood);
  }, [mood]);

  return <div ref={box} className={`mascot${className ? ` ${className}` : ""}`} style={width ? { width } : undefined} aria-hidden />;
}
