import React, { Suspense } from "react";
import { MakanLahApp } from "@/components/MakanLahApp";

function MakanLahLoadingFallback() {
  return (
    <div className="flex min-h-[100dvh] w-full items-center justify-center bg-[#F2EAE0] text-[#6E6259]">
      <div className="flex flex-col items-center gap-2.5">
        <div className="h-8 w-8 rounded-full border-2 border-[#FAD7C8] border-t-[#E04F26] animate-spin" />
        <p className="text-xs font-semibold tracking-wide text-[#6E6259]">
          Loading MakanLah!...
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
