"use client";

import { useSyncExternalStore } from "react";
import { parseMode, type ViaMode } from "@/lib/viaMoments";

const KEY = "via-mode";
let remembered: ViaMode = "full"; // used when the browser blocks storage

function read(): ViaMode {
  try {
    return parseMode(window.localStorage.getItem(KEY));
  } catch {
    return remembered;
  }
}

function subscribe(changed: () => void) {
  window.addEventListener(KEY, changed);
  window.addEventListener("storage", changed);
  return () => {
    window.removeEventListener(KEY, changed);
    window.removeEventListener("storage", changed);
  };
}

export function setViaMode(mode: ViaMode) {
  remembered = mode;
  try {
    window.localStorage.setItem(KEY, mode);
  } catch {
    /* the choice then lasts for this visit only */
  }
  window.dispatchEvent(new Event(KEY));
}

/** The user's choice for Via around the app, kept on this device. "off" on the server, so Via never flashes up first. */
export const useViaMode = () => useSyncExternalStore(subscribe, read, (): ViaMode => "off");
