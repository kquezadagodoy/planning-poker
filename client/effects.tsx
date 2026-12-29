import { useEffect, useRef } from "react";
import type { Effect } from "../shared/game.ts";

export const icons = [
  "📄",
  "💣",
  "🍅",
  "🪣",
  "🎉",
  "☕",
  "🚀",
  "🐔",
  "❤️",
  "⏰",
];
let context: AudioContext | undefined;
let clips: Promise<AudioBuffer> | undefined;
const playing = new Set<AudioBufferSourceNode>();
// El archivo contiene una pista de 800 ms por acción, en el orden de icons.
const delays = [400, 650, 650, 450, 0, 650, 0, 0, 100, 0];

export function enableSound(on: boolean) {
  if (!on) {
    for (const source of playing) if (source.buffer) source.stop();
    playing.clear();
    return;
  }
  if (on && window.AudioContext) {
    const ctx = (context ??= new AudioContext());
    void ctx.resume();
    clips ??= fetch("./interactions.mp3")
      .then((response) => response.arrayBuffer())
      .then((data) => ctx.decodeAudioData(data));
    void clips.catch(() => {
      clips = undefined;
    });
  }
}

function playInteraction(index: number, animate: boolean) {
  const ctx = context;
  if (!ctx || !clips) return;
  const when = ctx.currentTime + (animate ? delays[index] / 1000 : 0);
  const source = ctx.createBufferSource();
  const gain = ctx.createGain();
  gain.gain.value = 0.25;
  source.connect(gain).connect(ctx.destination);
  playing.add(source);
  source.onended = () => playing.delete(source);
  void clips
    .then((buffer) => {
      if (!playing.has(source)) return;
      source.buffer = buffer;
      source.start(when, index * 0.8, 0.8);
    })
    .catch(() => playing.delete(source));
}
function chime(pitch: number) {
  if (!context) return;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.frequency.value = pitch;
  oscillator.connect(gain).connect(context.destination);
  gain.gain.setValueAtTime(0.065, context.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.32);
  oscillator.start();
  oscillator.stop(context.currentTime + 0.33);
}
function point(id: string) {
  const el = document.querySelector<HTMLElement>(
    '[data-id="' + id + '"] .avatar',
  );
  const rect = el?.getBoundingClientRect();
  return {
    x: rect ? rect.left + rect.width / 2 : innerWidth / 2,
    y: rect ? rect.top + rect.height / 2 : innerHeight / 2,
    el,
  };
}
function Animation({
  effect: e,
  animate,
  sound,
}: {
  effect: Effect;
  animate: boolean;
  sound: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const flags = useRef({ animate, sound });
  useEffect(() => {
    if (flags.current.sound) {
      if (e.kind === "interact")
        playInteraction(e.index, flags.current.animate);
      else chime(e.kind === "consensus" ? 880 : 440);
    }
    if (!flags.current.animate || e.kind === "spin") return;
    const layer = ref.current!;
    const all: Animation[] = [];
    const from = point(e.from);
    const goal = point(e.target);
    function draw(
      x: number,
      y: number,
      symbol: string,
      frames: Keyframe[],
      duration: number,
      delay = 0,
    ) {
      const item = document.createElement("i");
      item.style.left = x + "px";
      item.style.top = y + "px";
      item.textContent = symbol;
      layer.appendChild(item);
      const animation = item.animate(frames, {
        duration,
        delay,
        fill: "backwards",
        easing: "ease-out",
        iterations: symbol === "⏰" ? 6 : 1,
      });
      animation.onfinish = () => item.remove();
      all.push(animation);
    }
    function burst(
      x: number,
      y: number,
      pieces: number,
      symbols: string[],
      delay = 0,
    ) {
      for (let i = 0; i < pieces; i++) {
        const a = (i * 2 * Math.PI) / pieces;
        const d = 45 + Math.random() * 85;
        const dx = Math.cos(a) * d;
        const dy = Math.sin(a) * d;
        draw(
          x,
          y,
          symbols[i % symbols.length],
          [
            { transform: "scale(.4)", opacity: 0 },
            {
              transform: "translate(" + dx + "px," + dy + "px) scale(.65)",
              offset: 0.55,
              opacity: 1,
            },
            {
              transform:
                "translate(" + dx + "px," + (dy + 80) + "px) rotate(125deg)",
              opacity: 0,
            },
          ],
          1250,
          delay,
        );
      }
    }
    const colors = ["🟧", "🟩", "🟦", "🟨", "🟪"];
    if (e.kind === "consensus") {
      const table = document.querySelector(".table")?.getBoundingClientRect();
      for (const x of [0.2, 0.5, 0.8])
        burst(
          innerWidth * x,
          table ? table.top + 30 : innerHeight * 0.3,
          16,
          colors,
          450,
        );
    } else {
      const i = e.index;
      const dx = from.x - goal.x,
        dy = from.y - goal.y;
      const flight = [
        { transform: "translate(" + dx + "px," + dy + "px)" },
        {
          transform:
            "translate(" + dx / 2 + "px," + (dy / 2 - 65) + "px) rotate(15deg)",
        },
        { transform: "translateY(0)" },
      ];
      const impact = [
        { transform: "translateY(-26px)" },
        { transform: "translateY(0)" },
        { transform: "translateY(-10px)" },
        { opacity: 0 },
      ];
      if (i === 0) draw(goal.x, goal.y, "🗯️", [...flight, ...impact], 1200);
      if (i === 1 || i === 2 || i === 5) {
        draw(goal.x, goal.y, icons[i], flight, 650);
        burst(
          goal.x,
          goal.y,
          6,
          [["💨"], ["🔴", "💥"], ["♨️"]][i === 5 ? 2 : i - 1],
          650,
        );
      }
      if (i === 3) {
        draw(
          goal.x,
          goal.y,
          "🪣",
          [
            { transform: "translateY(-110px)" },
            { transform: "translateY(-42px) rotate(135deg)" },
            { opacity: 0 },
          ],
          800,
        );
        burst(goal.x, goal.y, 9, ["💧"], 450);
      }
      if (i === 4) burst(goal.x, goal.y, 22, colors);
      if (i === 6)
        draw(
          goal.x + 24,
          goal.y,
          "🚀",
          [
            { transform: "translateY(0)" },
            { transform: "translateY(-90px)" },
            { opacity: 0 },
          ],
          1000,
        );
      if (i === 7)
        draw(
          goal.x,
          goal.y,
          "🐔",
          Array.from({ length: 13 }, (_, j) => ({
            transform:
              "translate(" +
              dx * (1 - j / 12) +
              "px," +
              (dy * (1 - j / 12) - (j % 2) * 16) +
              "px) rotate(" +
              (j % 2 ? 10 : -10) +
              "deg)",
          })),
          1400,
        );
      if (i === 8)
        for (const x of [-25, 5, 28])
          draw(
            goal.x + x,
            goal.y,
            "❤️",
            [
              { transform: "scale(.5)" },
              { transform: "translateY(-85px)", opacity: 0 },
            ],
            1250,
            x * 4 + 100,
          );
      if (i === 9)
        draw(
          goal.x,
          goal.y - 28,
          "⏰",
          [{ transform: "rotate(-20deg)" }, { transform: "rotate(20deg)" }],
          170,
        );
      if (goal.el && [1, 6, 9].includes(i)) {
        const frames =
          i === 6
            ? ["none", "translateY(-90px)", "none"]
            : ["none", "translateX(-5px)", "translateX(5px)", "none"];
        all.push(
          goal.el.animate(
            frames.map((transform) => ({ transform })),
            {
              duration: i === 6 ? 1100 : 180,
              iterations: i === 6 ? 1 : 4,
              delay: i === 1 ? 640 : 0,
            },
          ),
        );
      }
    }
    return () => all.forEach((a) => a.cancel());
  }, [e]);
  return (
    <div ref={ref} className="effects" hidden={!animate} aria-hidden="true" />
  );
}
export function Effects({
  effects,
  animate,
  sound,
}: {
  effects: Effect[];
  animate: boolean;
  sound: boolean;
}) {
  return effects.map((e) => (
    <Animation key={e.id} effect={e} animate={animate} sound={sound} />
  ));
}
