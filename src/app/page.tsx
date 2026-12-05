import React, { Suspense } from "react";
import { MakanLahApp } from "@/components/MakanLahApp";

function MakanLahLoadingFallback() {
  return (
    <div className="flex min-h-[100dvh] w-full items-center justify-center bg-[#06090e] text-slate-300">
      <div className="flex flex-col items-center gap-2">
        <div className="h-8 w-8 rounded-full border-2 border-emerald-400/30 border-t-emerald-400 animate-spin" />
        <p className="text-xs font-medium tracking-wide text-slate-400">
          Loading MakanLah...
        </p>
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<MakanLahLoadingFallback />}>
      <MakanLahApp />
    </Suspense>
  );
}
