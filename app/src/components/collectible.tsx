"use client";

import { motion } from "motion/react";
import { RARITIES, RARITY_COLORS } from "@/lib/lootly/catalog";
import { cardImageSrc } from "@/lib/lootly/card-svg";
import { cx } from "./ui";

export function CardImage({ template, serial, className, glow = true }: { template: number; serial?: number; className?: string; glow?: boolean }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={cardImageSrc(template, serial)} alt="" draggable={false}
      className={cx("aspect-[300/420] select-none rounded-[14px]", className ?? "w-full")}
      style={glow ? { filter: "drop-shadow(0 12px 28px rgb(0 0 0 / .45))" } : undefined} />
  );
}

export function RarityTag({ rarity }: { rarity: number }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider" style={{ color: RARITY_COLORS[rarity] }}>
      <span className="size-1.5 rounded-full" style={{ background: RARITY_COLORS[rarity] }} />
      {RARITIES[rarity]}
    </span>
  );
}

export function TiltCard({ template, serial, className }: { template: number; serial?: number; className?: string }) {
  return (
    <motion.div whileHover={{ rotateY: 8, rotateX: -6, scale: 1.03 }} transition={{ type: "spring", stiffness: 260, damping: 18 }}
      style={{ transformPerspective: 900 }} className={cx("relative", className)}>
      <CardImage template={template} serial={serial} />
    </motion.div>
  );
}
