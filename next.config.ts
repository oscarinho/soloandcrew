import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // I1: el CSV (máx. 1 MB) viaja en el formulario de cada paso del importador.
  // W1: la escena de una pizarra (máx. 5 MB) viaja en el autoguardado.
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
};

export default nextConfig;
