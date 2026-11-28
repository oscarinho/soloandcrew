"use client";

import dynamic from "next/dynamic";

export const DocumentEditorLoader = dynamic(() => import("./editor").then((module) => module.DocumentEditor), {
  ssr: false,
  loading: () => <p>Cargando editor…</p>,
});
