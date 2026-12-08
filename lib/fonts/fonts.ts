import { GeistMono } from "geist/font/mono";
import { Urbanist, Noto_Nastaliq_Urdu, Noto_Naskh_Arabic } from "next/font/google";

// Primary sans-serif — Urbanist (replaces Geist Sans for the admin UI)
export const urbanistFont = Urbanist({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-urbanist",
  display: "swap",
});

// Keep Geist Mono for monospace (code, IDs, timestamps)
export const geistMono = GeistMono;

// Urdu font - Noto Nastaliq Urdu for Urdu language
export const urduFont = Noto_Nastaliq_Urdu({
  subsets: ["arabic"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-urdu",
  display: "swap",
});

// Arabic font - Noto Naskh Arabic for Arabic language
export const arabicFont = Noto_Naskh_Arabic({
  subsets: ["arabic"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-arabic",
  display: "swap",
});
