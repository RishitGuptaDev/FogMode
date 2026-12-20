import type { Config } from "tailwindcss";
const config: Config = {
  content: ["./app/**/*.{js,ts,jsx,tsx,mdx}", "./components/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: { extend: { colors: { fog: { 950: "#050b17", 900: "#091326", 800: "#10213b", 700: "#183455", 400: "#75c7ff" } } } },
  plugins: []
};
export default config;
