/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      colors: {
        kaspa: {
          bg: "#0B0F17",
          card: "#131A26",
          border: "#1E293B",
          teal: "#49EACB",
        },
      },
    },
  },
  plugins: [],
};
