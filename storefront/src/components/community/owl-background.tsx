"use client";

const sources = [
  "/owls/love.webp",
  "/owls/funny.webp",
  "/owls/sad.webp",
  "/owls/wow.webp",
  "/owls/angry.webp",
  "/owls/thanks.webp",
];

const positions = [
  [3, 4], [25, 2], [48, 5], [72, 3], [91, 7],
  [12, 17], [36, 15], [60, 18], [83, 16], [2, 29],
  [25, 31], [49, 28], [73, 32], [94, 29], [13, 43],
  [38, 44], [62, 42], [86, 45], [3, 57], [27, 59],
  [51, 56], [75, 60], [94, 57], [14, 72], [39, 73],
  [63, 70], [87, 74], [4, 87], [49, 89], [82, 88],
];

export default function OwlBackground() {
  return (
    <div
      aria-hidden="true"
      className="py-owl-bg pointer-events-none absolute inset-0 z-0 overflow-hidden"
    >
      {positions.map(([left, top], index) => (
        <img
          key={index}
          src={sources[index % sources.length]}
          alt=""
          draggable={false}
          className="absolute h-10 w-10 object-contain opacity-[0.13] sm:h-14 sm:w-14"
          style={{
            left: `${left}%`,
            top: `${top}%`,
            transform: `rotate(${index % 2 === 0 ? 0 : 180}deg)`,
          }}
        />
      ))}
    </div>
  );
}
