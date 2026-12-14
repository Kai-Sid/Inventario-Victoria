/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#141311",
        inksoft: "#1D1B18",
        gold: "#C49A3A",
        goldsoft: "#E1C477",
        paper: "#F5F0E7",
        card: "#FFFCF7",
        copy: "#24211D",
        line: "#E7DDCC",
        muted: "#777168",
        danger: "#8E3E3E",
        ok: "#1E6B46",
      },
      fontFamily: {
        sans: ["Outfit", "Segoe UI", "sans-serif"],
        serif: ["Cormorant Garamond", "Georgia", "serif"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(20, 19, 17, 0.04), 0 14px 36px rgba(20, 19, 17, 0.06)",
      },
    },
  },
  plugins: [],
};
