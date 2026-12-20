/** @type {import('next').NextConfig} */
const nextConfig = {
  // three.js ships modern ESM; let Next compile it with the app.
  transpilePackages: ["three"]
};
export default nextConfig;
