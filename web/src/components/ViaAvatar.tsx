"use client";

import { Blobatar } from "@blobatar/react";
import { happy, idle, sleepy, thinking, unsure, wink } from "blobatar/expression";
import "blobatar/motion.css";
import type { Mood } from "@/lib/intake";

const FACES = { idle, happy, thinking, unsure, wink, sleepy };
// The app's orange and its ink (the dark theme's accent pair), which read well on both backgrounds.
const COLORS = { head: "#ee6124", eye: "#1a0d05" };

/** Via, the guide. One fixed name, shape and colour, so everyone meets the same face. Decorative: whatever Via
 * says is real text beside it. The library holds still for people who turn motion off. */
export function ViaAvatar({ mood = "idle", size = 96 }: { mood?: Mood | "wink" | "sleepy"; size?: number }) {
  // The version is pinned in package.json: a new major of blobatar would redraw Via.
  return <Blobatar name="Via" size={size} palette={COLORS} traits={{ shape: 0.05 }} animate="always" expression={FACES[mood]} aria-hidden />;
}
