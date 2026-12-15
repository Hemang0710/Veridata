import type { Config } from "tailwindcss";

// Dark mode follows the OS preference ("media") — no toggle to wire up.
const config: Config = {
  darkMode: "media",
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      // One accent color, used sparingly. Matches the chart's existing blue.
      colors: { accent: { DEFAULT: "#2563eb", hover: "#1d4ed8" } },
    },
  },
  plugins: [],
};

export default config;
