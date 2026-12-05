"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Compass,
  ExternalLink,
  Eye,
  Footprints,
  MapPin,
  Orbit,
  ShieldCheck,
  Utensils,
  X,
} from "lucide-react";
import type { PollOption } from "@/types/makanlah";
import {
  buildGoogleMapsPlaceUrl,
  buildStreetViewUrl,
  buildWalkingDirectionsUrl,
} from "@/lib/sg-zones";

export interface Map3DSheetProps {
  open: boolean;
  onClose: () => void;
  focusedOption: PollOption | null;
  allOptions: PollOption[];
  hasGoogleMapsKey: boolean;
}

interface Camera3DTarget {
  center: { lat: number; lng: number; altitude?: number };
  tilt?: number;
  range?: number;
  heading?: number;
}

interface GmpMap3DElement extends HTMLElement {
  center?: { lat: number; lng: number; altitude?: number };
  range?: number;
  tilt?: number;
  heading?: number;
  mode?: string;
  flyCameraTo?: (options: {
    endCamera: Camera3DTarget;
    durationMillis?: number;
  }) => void;
  flyCameraAround?: (options: {
    camera: Camera3DTarget;
    durationMillis?: number;
    repeatCount?: number;
  }) => void;
  stopCameraAnimation?: () => void;
}

interface GoogleMaps3DLibrary {
  Map3DElement?: new (options?: Record<string, unknown>) => GmpMap3DElement;
  Marker3DInteractiveElement?: new (options?: Record<string, unknown>) => HTMLElement;
  Marker3DElement?: new (options?: Record<string, unknown>) => HTMLElement;
  MapMode?: Record<string, string>;
  AltitudeMode?: Record<string, string>;
}

interface GoogleMarkerLibrary {
  PinElement?: new (options?: Record<string, unknown>) => {
    element?: HTMLElement;
  } & HTMLElement;
}

declare global {
  interface Window {
    gm_authFailure?: () => void;
    google?: {
      maps?: {
        importLibrary?: (lib: string) => Promise<Record<string, unknown>>;
      };
    };
  }
}

let googleMaps3dScriptPromise: Promise<boolean> | null = null;

function loadGoogleMaps3DScript(apiKey: string): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.google?.maps?.importLibrary) return Promise.resolve(true);
  if (googleMaps3dScriptPromise) return googleMaps3dScriptPromise;

  googleMaps3dScriptPromise = new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-makanlah-gmaps="true"]'
    );
    if (existing) {
      existing.addEventListener("load", () =>
        resolve(Boolean(window.google?.maps?.importLibrary))
      );
      existing.addEventListener("error", () => resolve(false));
      return;
    }

    const script = document.createElement("script");
    script.dataset.makanlahGmaps = "true";
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      apiKey
    )}&v=beta&libraries=maps3d,marker`;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(Boolean(window.google?.maps?.importLibrary));
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });

  return googleMaps3dScriptPromise;
}

export function Map3DSheet({
  open,
  onClose,
  focusedOption,
  allOptions,
  hasGoogleMapsKey,
}: Map3DSheetProps) {
  const options = useMemo(() => {
    if (allOptions.length > 0) return allOptions;
    return focusedOption ? [focusedOption] : [];
  }, [allOptions, focusedOption]);

  const [selectedId, setSelectedId] = useState<string | null>(
    focusedOption?.id ?? options[0]?.id ?? null
  );
  const [isOrbiting, setIsOrbiting] = useState(true);
  const [engineMode, setEngineMode] = useState<"google3d" | "maplibre">("maplibre");
  const [googleFailed, setGoogleFailed] = useState(false);

  const publicGoogleKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "";
  const shouldTryGoogle3D = Boolean(
    (hasGoogleMapsKey || publicGoogleKey) && publicGoogleKey && !googleFailed
  );

  // Sync selected option only when sheet opens or focusedOption changes
  useEffect(() => {
    if (!open) return;
    if (focusedOption) {
      setSelectedId(focusedOption.id);
    } else if (options[0]) {
      setSelectedId(options[0].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, focusedOption?.id]);

  const selectedOption = useMemo(
    () =>
      options.find((o) => o.id === selectedId) ??
      focusedOption ??
      options[0] ??
      null,
    [options, selectedId, focusedOption]
  );

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const maplibreMapRef = useRef<import("maplibre-gl").Map | null>(null);
  const maplibreMarkersRef = useRef<
    Array<{ id: string; marker: import("maplibre-gl").Marker; el: HTMLButtonElement }>
  >([]);
  const google3dElRef = useRef<GmpMap3DElement | null>(null);
  const googleHeadingRef = useRef<number>(-22);
  const lastGoogleFlownIdRef = useRef<string | null>(null);
  const lastMaplibreFlownIdRef = useRef<string | null>(null);
  const mountOrbitTimerRef = useRef<number | null>(null);
  const orbitRafRef = useRef<number | null>(null);
  const isOrbitingRef = useRef<boolean>(isOrbiting);

  useEffect(() => {
    isOrbitingRef.current = isOrbiting;
  }, [isOrbiting]);

  // Engine A: Google Maps Photorealistic 3D Tiles (<gmp-map-3d> + Marker3DInteractiveElement)
  useEffect(() => {
    if (!open || !shouldTryGoogle3D || !selectedOption) return;
    let cancelled = false;

    const prevAuthFailure = window.gm_authFailure;
    window.gm_authFailure = () => {
      if (!cancelled) {
        setGoogleFailed(true);
        setEngineMode("maplibre");
      }
      if (typeof prevAuthFailure === "function") prevAuthFailure();
    };

    const mountGoogle3D = async () => {
      const loaded = await loadGoogleMaps3DScript(publicGoogleKey);
      if (cancelled) return;
      if (!loaded || !window.google?.maps?.importLibrary || !mapContainerRef.current) {
        setGoogleFailed(true);
        setEngineMode("maplibre");
        return;
      }

      try {
        const maps3dLib = (await window.google.maps.importLibrary(
          "maps3d"
        )) as unknown as GoogleMaps3DLibrary;
        const markerLib = (await window.google.maps
          .importLibrary("marker")
          .catch(() => null)) as unknown as GoogleMarkerLibrary | null;

        if (cancelled || !mapContainerRef.current) return;

        const {
          Map3DElement,
          Marker3DInteractiveElement,
          Marker3DElement,
          MapMode,
          AltitudeMode,
        } = maps3dLib;

        const initialCamera: Camera3DTarget = {
          center: { lat: selectedOption.lat, lng: selectedOption.lng, altitude: 16 },
          range: 420,
          tilt: 62,
          heading: googleHeadingRef.current,
        };

        mapContainerRef.current.innerHTML = "";

        const map3d: GmpMap3DElement = Map3DElement
          ? new Map3DElement({
              ...initialCamera,
              mode: MapMode?.HYBRID ?? "HYBRID",
            })
          : (document.createElement("gmp-map-3d") as GmpMap3DElement);

        map3d.style.width = "100%";
        map3d.style.height = "100%";
        map3d.style.display = "block";

        if (!Map3DElement) {
          map3d.setAttribute("mode", "HYBRID");
          map3d.setAttribute(
            "center",
            `${selectedOption.lat},${selectedOption.lng},16`
          );
          map3d.setAttribute("range", "420");
          map3d.setAttribute("tilt", "62");
          map3d.setAttribute("heading", String(googleHeadingRef.current));
        }

        const MarkerCtor = Marker3DInteractiveElement || Marker3DElement;
        if (MarkerCtor) {
          for (const opt of options) {
            const isMuis = opt.badge_type === "muis_verified";
            const isMixed = opt.badge_type === "mixed_hawker";
            const accent = isMuis ? "#15803D" : isMixed ? "#D97706" : "#E04F26";

            const markerEl = new MarkerCtor({
              position: { lat: opt.lat, lng: opt.lng, altitude: 20 },
              altitudeMode: AltitudeMode?.RELATIVE_TO_MESH ?? "RELATIVE_TO_MESH",
              extruded: true,
              label: opt.name,
              title: `${opt.name} · ${opt.badge_label}`,
            });

            if (markerLib?.PinElement) {
              try {
                const pin = new markerLib.PinElement({
                  background: opt.id === selectedOption.id ? "#E04F26" : accent,
                  borderColor: "#ffffff",
                  glyphColor: "#ffffff",
                  scale: opt.id === selectedOption.id ? 1.25 : 1.05,
                });
                const pinNode = pin.element ?? (pin as unknown as HTMLElement);
                if (pinNode instanceof Node) {
                  markerEl.append(pinNode);
                }
              } catch {
                // Default 3D pin renders cleanly
              }
            }

            markerEl.addEventListener("gmp-click", () => {
              setSelectedId(opt.id);
            });

            map3d.append(markerEl);
          }
        }

        mapContainerRef.current.appendChild(map3d);
        google3dElRef.current = map3d;
        lastGoogleFlownIdRef.current = selectedOption.id;
        setEngineMode("google3d");

        mountOrbitTimerRef.current = window.setTimeout(() => {
          if (cancelled || !google3dElRef.current || !isOrbitingRef.current) return;
          try {
            google3dElRef.current.flyCameraAround?.({
              camera: {
                center: {
                  lat: selectedOption.lat,
                  lng: selectedOption.lng,
                  altitude: 16,
                },
                range: 340,
                tilt: 62,
                heading: googleHeadingRef.current,
              },
              durationMillis: 26000,
              repeatCount: 2,
            });
          } catch {
            // ignore
          }
        }, 650);
      } catch {
        if (!cancelled) {
          setGoogleFailed(true);
          setEngineMode("maplibre");
        }
      }
    };

    mountGoogle3D();

    return () => {
      cancelled = true;
      window.gm_authFailure = prevAuthFailure;
      if (mountOrbitTimerRef.current) {
        window.clearTimeout(mountOrbitTimerRef.current);
        mountOrbitTimerRef.current = null;
      }
      lastGoogleFlownIdRef.current = null;
      if (google3dElRef.current) {
        try {
          google3dElRef.current.stopCameraAnimation?.();
        } catch {
          // ignore
        }
        google3dElRef.current.remove();
        google3dElRef.current = null;
      }
    };
    // Mount once per open when Google 3D is active
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, shouldTryGoogle3D]);

  // Smooth flyCameraTo + optional orbit when switching venues in Google 3D mode
  useEffect(() => {
    if (
      !open ||
      engineMode !== "google3d" ||
      !selectedOption ||
      !google3dElRef.current
    ) {
      return;
    }

    if (lastGoogleFlownIdRef.current === selectedOption.id) {
      return;
    }
    lastGoogleFlownIdRef.current = selectedOption.id;

    if (mountOrbitTimerRef.current) {
      window.clearTimeout(mountOrbitTimerRef.current);
      mountOrbitTimerRef.current = null;
    }

    const el = google3dElRef.current;
    googleHeadingRef.current = (googleHeadingRef.current + 36) % 360;
    const targetCamera: Camera3DTarget = {
      center: { lat: selectedOption.lat, lng: selectedOption.lng, altitude: 16 },
      tilt: 62,
      range: 330,
      heading: googleHeadingRef.current,
    };

    let orbitTimer: number | null = null;
    try {
      el.stopCameraAnimation?.();
      if (typeof el.flyCameraTo === "function") {
        el.flyCameraTo({
          endCamera: targetCamera,
          durationMillis: 1550,
        });
        if (isOrbitingRef.current && typeof el.flyCameraAround === "function") {
          orbitTimer = window.setTimeout(() => {
            if (!google3dElRef.current || !isOrbitingRef.current) return;
            try {
              google3dElRef.current.flyCameraAround?.({
                camera: targetCamera,
                durationMillis: 26000,
                repeatCount: 2,
              });
            } catch {
              // ignore
            }
          }, 1650);
        }
      } else {
        el.setAttribute(
          "center",
          `${selectedOption.lat},${selectedOption.lng},16`
        );
      }
    } catch {
      // ignore
    }

    return () => {
      if (orbitTimer) window.clearTimeout(orbitTimer);
    };
  }, [open, engineMode, selectedOption]);

  const handleToggleOrbit = () => {
    setIsOrbiting((prev) => {
      const next = !prev;
      if (engineMode === "google3d" && google3dElRef.current && selectedOption) {
        try {
          if (!next) {
            google3dElRef.current.stopCameraAnimation?.();
          } else {
            google3dElRef.current.flyCameraAround?.({
              camera: {
                center: {
                  lat: selectedOption.lat,
                  lng: selectedOption.lng,
                  altitude: 16,
                },
                range: 330,
                tilt: 62,
                heading: googleHeadingRef.current,
              },
              durationMillis: 26000,
              repeatCount: 2,
            });
          }
        } catch {
          // ignore
        }
      }
      return next;
    });
  };

  // Engine B: MapLibre GL 3D (crisp daylight OpenFreeMap Liberty fallback)
  useEffect(() => {
    if (!open || shouldTryGoogle3D || !selectedOption) return;
    let cancelled = false;
    setEngineMode("maplibre");

    const initMapLibre = async () => {
      if (!mapContainerRef.current) return;
      const maplibregl = (await import("maplibre-gl")).default;
      if (cancelled || !mapContainerRef.current) return;

      mapContainerRef.current.innerHTML = "";

      const map = new maplibregl.Map({
        container: mapContainerRef.current,
        style: "https://tiles.openfreemap.org/styles/liberty",
        center: [selectedOption.lng, selectedOption.lat],
        zoom: 16.4,
        pitch: 60,
        bearing: -22,
        maxPitch: 75,
      });

      maplibreMapRef.current = map;

      const pauseOrbit = () => {
        isOrbitingRef.current = false;
        setIsOrbiting(false);
      };
      map.on("dragstart", pauseOrbit);
      map.on("rotatestart", pauseOrbit);
      map.on("pitchstart", pauseOrbit);

      map.on("load", () => {
        if (cancelled) return;

        // Keep OpenFreeMap Liberty bright and natural; add 3D building extrusion if missing
        try {
          const style = map.getStyle();
          const layers = style?.layers ?? [];
          const hasExtrusion = layers.some((l) => l.type === "fill-extrusion");
          if (!hasExtrusion && style?.sources?.["openmaptiles"]) {
            map.addLayer({
              id: "makanlah-3d-buildings",
              source: "openmaptiles",
              "source-layer": "building",
              type: "fill-extrusion",
              minzoom: 14,
              paint: {
                "fill-extrusion-color": "#e5ddd0",
                "fill-extrusion-height": [
                  "coalesce",
                  ["get", "render_height"],
                  18,
                ],
                "fill-extrusion-base": [
                  "coalesce",
                  ["get", "render_min_height"],
                  0,
                ],
                "fill-extrusion-opacity": 0.85,
              },
            });
          }
        } catch {
          // OpenFreeMap Liberty already includes crisp 3D buildings by default
        }

        lastMaplibreFlownIdRef.current = selectedOption.id;
        map.flyTo({
          center: [selectedOption.lng, selectedOption.lat],
          zoom: 17.2,
          pitch: 60,
          bearing: -16,
          duration: 1400,
          essential: true,
        });

        const createdMarkers: Array<{
          id: string;
          marker: import("maplibre-gl").Marker;
          el: HTMLButtonElement;
        }> = [];

        for (const opt of options) {
          const isMuis = opt.badge_type === "muis_verified";
          const isMixed = opt.badge_type === "mixed_hawker";
          const isFocused = opt.id === selectedOption.id;

          const el = document.createElement("button");
          el.type = "button";
          el.className = "makanlah-3d-marker focus:outline-none";
          el.style.cssText =
            "display:flex;flex-direction:column;align-items:center;cursor:pointer;transform:translateY(-8px);";

          const accent = isFocused
            ? "#E04F26"
            : isMuis
              ? "#15803D"
              : isMixed
                ? "#D97706"
                : "#6E6259";

          const label = document.createElement("div");
          label.textContent = opt.name;
          label.style.cssText = `
            padding: 4px 10px;
            border-radius: 999px;
            font-size: 11px;
            font-weight: 700;
            white-space: nowrap;
            color: ${isFocused ? "#FFFFFF" : "#1F1A17"};
            background: ${isFocused ? "#E04F26" : "#FFFFFF"};
            border: 1.5px solid ${accent};
            box-shadow: 0 4px 14px rgba(31, 26, 23, 0.22);
            margin-bottom: 4px;
            transition: transform 0.2s ease, background 0.2s ease;
          `;

          const pin = document.createElement("div");
          pin.style.cssText = `
            width: ${isFocused ? "16px" : "12px"};
            height: ${isFocused ? "16px" : "12px"};
            border-radius: 999px;
            background: ${accent};
            border: 2.5px solid #FFFFFF;
            box-shadow: 0 2px 8px rgba(31, 26, 23, 0.35);
            transition: all 0.2s ease;
          `;

          el.appendChild(label);
          el.appendChild(pin);
          el.onclick = (e) => {
            e.stopPropagation();
            setSelectedId(opt.id);
          };

          const marker = new maplibregl.Marker({ element: el, anchor: "bottom" })
            .setLngLat([opt.lng, opt.lat])
            .addTo(map);

          createdMarkers.push({ id: opt.id, marker, el });
        }

        maplibreMarkersRef.current = createdMarkers;

        let lastTime = performance.now();
        const rotateFrame = (now: number) => {
          if (cancelled) return;
          const dt = now - lastTime;
          lastTime = now;
          if (isOrbitingRef.current && map && !map.isMoving()) {
            map.setBearing(map.getBearing() + dt * 0.008);
          }
          orbitRafRef.current = window.requestAnimationFrame(rotateFrame);
        };
        orbitRafRef.current = window.requestAnimationFrame(rotateFrame);
      });
    };

    initMapLibre();

    return () => {
      cancelled = true;
      if (orbitRafRef.current) {
        window.cancelAnimationFrame(orbitRafRef.current);
        orbitRafRef.current = null;
      }
      for (const item of maplibreMarkersRef.current) {
        item.marker.remove();
      }
      maplibreMarkersRef.current = [];
      if (maplibreMapRef.current) {
        maplibreMapRef.current.remove();
        maplibreMapRef.current = null;
      }
      lastMaplibreFlownIdRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, shouldTryGoogle3D]);

  // Smooth flyTo when user taps another venue pill in MapLibre mode
  useEffect(() => {
    if (
      !open ||
      engineMode !== "maplibre" ||
      !selectedOption ||
      !maplibreMapRef.current
    ) {
      return;
    }

    if (lastMaplibreFlownIdRef.current === selectedOption.id) {
      return;
    }
    lastMaplibreFlownIdRef.current = selectedOption.id;

    const map = maplibreMapRef.current;
    const nextBearing = (map.getBearing() + 28) % 360;
    map.flyTo({
      center: [selectedOption.lng, selectedOption.lat],
      zoom: 17.2,
      pitch: 60,
      bearing: nextBearing,
      duration: 1600,
      essential: true,
    });

    for (const item of maplibreMarkersRef.current) {
      const isFocused = item.id === selectedOption.id;
      item.el.style.zIndex = isFocused ? "20" : "5";
      item.el.style.transform = isFocused
        ? "translateY(-10px) scale(1.08)"
        : "translateY(-6px) scale(0.94)";
      const labelDiv = item.el.firstElementChild as HTMLElement | null;
      if (labelDiv) {
        labelDiv.style.background = isFocused ? "#E04F26" : "#FFFFFF";
        labelDiv.style.color = isFocused ? "#FFFFFF" : "#1F1A17";
        labelDiv.style.borderColor = isFocused ? "#E04F26" : "#EDE4D8";
      }
    }
  }, [open, engineMode, selectedOption]);

  const mapsHref = selectedOption
    ? selectedOption.maps_url ||
      buildGoogleMapsPlaceUrl(
        selectedOption.name,
        selectedOption.address,
        selectedOption.lat,
        selectedOption.lng
      )
    : "#";
  const walkHref = selectedOption
    ? buildWalkingDirectionsUrl(
        selectedOption.name,
        selectedOption.lat,
        selectedOption.lng,
        selectedOption.nearest_mrt
      )
    : "#";
  const streetViewHref = selectedOption
    ? buildStreetViewUrl(selectedOption.lat, selectedOption.lng)
    : "#";

  return (
    <AnimatePresence>
      {open && selectedOption && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-[#1F1A17]/45 backdrop-blur-sm p-0 md:p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ y: "100%", opacity: 0.85 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: "100%", opacity: 0.85 }}
            transition={{ type: "spring", stiffness: 320, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="relative flex h-[90dvh] md:h-[min(780px,90dvh)] lg:h-[82vh] w-full max-w-[540px] lg:max-w-4xl flex-col overflow-hidden rounded-t-[28px] md:rounded-[28px] border border-[#EDE4D8] bg-[#FAF6F0] shadow-[0_24px_70px_rgba(31,26,23,0.28)]"
          >
            {/* Top Bar + Terracotta-Red Venue Selector Pills */}
            <div className="z-20 shrink-0 border-b border-[#EDE4D8] bg-white px-4 pt-3 pb-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#EDE4D8] bg-[#FAF6F0] px-2.5 py-1 text-[11px] font-semibold text-[#1F1A17]">
                  <Compass className="h-3.5 w-3.5 text-[#E04F26]" />
                  {engineMode === "google3d"
                    ? "Google 3D Map"
                    : "3D Singapore Map"}
                </span>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleToggleOrbit}
                    title="Toggle 3D Orbit"
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                      isOrbiting
                        ? "border-[#FAD7C8] bg-[#FFF2EC] text-[#E04F26]"
                        : "border-[#EDE4D8] bg-[#FAF6F0] text-[#6E6259] hover:text-[#1F1A17]"
                    }`}
                  >
                    <Orbit className="h-3.5 w-3.5" />
                    {isOrbiting ? "Orbit" : "Paused"}
                  </button>

                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close 3D map"
                    className="flex h-8 w-8 items-center justify-center rounded-full border border-[#EDE4D8] bg-[#FAF6F0] text-[#6E6259] transition hover:bg-[#F2EAE0] hover:text-[#1F1A17] cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Venue Selector Pills */}
              <div className="mt-2.5 flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                {options.map((opt) => {
                  const isActive = opt.id === selectedOption.id;
                  const isMuis = opt.badge_type === "muis_verified";
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSelectedId(opt.id)}
                      className={`shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                        isActive
                          ? "border-[#E04F26] bg-[#E04F26] text-white shadow-sm"
                          : "border-[#EDE4D8] bg-white text-[#1F1A17] hover:border-[#DFD4C4] hover:bg-[#FAF6F0]"
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          isActive
                            ? "bg-white"
                            : isMuis
                              ? "bg-emerald-600"
                              : "bg-amber-500"
                        }`}
                      />
                      <span className="max-w-[160px] truncate">{opt.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3D Map Viewport */}
            <div className="relative flex-1 bg-[#EAE3D5] overflow-hidden">
              <div ref={mapContainerRef} className="h-full w-full" />

              <div className="pointer-events-none absolute left-3 top-3 rounded-lg border border-[#E8DFD1] bg-white/90 px-2.5 py-1 text-[10px] font-mono font-medium text-[#6E6259] shadow-sm backdrop-blur-sm">
                {selectedOption.lat.toFixed(4)}°N, {selectedOption.lng.toFixed(4)}°E
              </div>
            </div>

            {/* Clean White Bottom Venue Detail Card */}
            <div className="z-20 shrink-0 border-t border-[#E8DFD1] bg-white p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 mb-1">
                    {selectedOption.badge_type === "muis_verified" ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                        <ShieldCheck className="h-3 w-3" />
                        Halal · MUIS Certified
                      </span>
                    ) : selectedOption.badge_type === "mixed_hawker" ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                        <Utensils className="h-3 w-3" />
                        Mixed Hawker
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#E8DFD1] bg-[#FBF8F3] px-2 py-0.5 text-[10px] font-semibold text-[#6E6259]">
                        <MapPin className="h-3 w-3" />
                        Verified
                      </span>
                    )}

                    {selectedOption.nearest_mrt && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-[#6E6259]">
                        <Footprints className="h-3 w-3 text-[#9A8E83]" />
                        {selectedOption.walking_mins ?? 5} min ·{" "}
                        {selectedOption.nearest_mrt}
                      </span>
                    )}
                  </div>

                  <h4 className="text-base font-bold text-[#1F1A17] leading-tight truncate">
                    {selectedOption.name}
                  </h4>
                  <p className="text-xs text-[#6E6259] mt-0.5 truncate">
                    {selectedOption.address}
                  </p>
                </div>

                <span className="shrink-0 rounded-lg border border-[#E8DFD1] bg-[#FBF8F3] px-2.5 py-1 text-[11px] font-bold text-[#1F1A17]">
                  {selectedOption.price_signal}
                </span>
              </div>

              {/* 1-Tap Maps Action Strip */}
              <div className="grid grid-cols-3 gap-2">
                <a
                  href={mapsHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-[#E04F26] px-2.5 py-2.5 text-[11px] font-bold text-white shadow-sm transition hover:bg-[#C63D19]"
                >
                  <MapPin className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">Google Maps</span>
                  <ExternalLink className="h-2.5 w-2.5 opacity-80 shrink-0" />
                </a>

                <a
                  href={walkHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-[#EDE4D8] bg-[#FAF6F0] px-2.5 py-2.5 text-[11px] font-semibold text-[#1F1A17] transition hover:bg-[#F2EAE0]"
                >
                  <Footprints className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                  <span className="truncate">Directions</span>
                </a>

                <a
                  href={streetViewHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-[#EDE4D8] bg-[#FAF6F0] px-2.5 py-2.5 text-[11px] font-semibold text-[#1F1A17] transition hover:bg-[#F2EAE0]"
                >
                  <Eye className="h-3.5 w-3.5 text-[#6E6259] shrink-0" />
                  <span className="truncate">Street View</span>
                </a>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default Map3DSheet;
