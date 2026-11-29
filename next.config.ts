import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // I1: el CSV (máx. 1 MB) viaja en el formulario de cada paso del importador.
  experimental: { serverActions: { bodySizeLimit: "2mb" } },
};

export default nextConfig;
