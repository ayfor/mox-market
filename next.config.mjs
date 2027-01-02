/** @type {import('next').NextConfig} */
const nextConfig = {
  turbopack: {},
  images: {
    remotePatterns: [new URL("https://cards.scryfall.io/**")],
  },
  experimental: {
    // S0.5 Deviation 5: Next 16.3 made `next build` type-check through the
    // tsc CLI (#96497), which checks test files that 16.1.6 skipped. This
    // keeps 16.1.6's checker and scope until the test files type-check
    // cleanly (follow-up F5).
    useTypeScriptCli: false,
  },
};

export default nextConfig;
