import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        page:    "#0a0b10",
        card:    "#15161e",
        card2:   "#1e2029",
        border:  "#252636",
        accent:  "#6366f1",
        accent2: "#8b5cf6",
        income:  "#34d399",
        expense: "#f87171",
        text:    "#f5f6fa",
        muted:   "#8b90a0",
        subtle:  "#6b7081",
        dim:     "#565b6e",
        secondary: "#9da3b4",
        nav:     "#818cf8",
      },
    },
  },
  plugins: [
    function ({ addUtilities }: { addUtilities: (u: Record<string, Record<string, string>>) => void }) {
      addUtilities({
        ".scrollbar-hide": {
          "-ms-overflow-style": "none",
          "scrollbar-width": "none",
        },
        ".scrollbar-hide::-webkit-scrollbar": { display: "none" },
      });
    },
  ],
};
export default config;
