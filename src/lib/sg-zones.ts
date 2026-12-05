export interface SgZone {
  id: string;
  label: string;
  mrtName: string;
  lat: number;
  lng: number;
  aliases: string[];
}

export const SG_ZONES: SgZone[] = [
  {
    id: "bugis",
    label: "Bugis",
    mrtName: "Bugis MRT",
    lat: 1.3008,
    lng: 103.8559,
    aliases: ["bugis", "kampong glam", "arab street", "haji lane", "bencoolen", "rochor", "bras basah", "bugis+"],
  },
  {
    id: "cbd_tanjong_pagar",
    label: "CBD / Tanjong Pagar",
    mrtName: "Tanjong Pagar MRT",
    lat: 1.2764,
    lng: 103.8457,
    aliases: ["cbd", "tanjong pagar", "raffles place", "telok ayer", "amoy", "maxwell", "lau pa sat", "marina bay", "shenton", "outram", "chinatown"],
  },
  {
    id: "orchard",
    label: "Orchard",
    mrtName: "Orchard MRT",
    lat: 1.3048,
    lng: 103.8318,
    aliases: ["orchard", "somerset", "dhoby ghaut", "ion", "313", "plaza sing", "plaza singapura", "takashimaya", "ngee ann"],
  },
  {
    id: "city_hall",
    label: "City Hall",
    mrtName: "City Hall MRT",
    lat: 1.2932,
    lng: 103.8522,
    aliases: ["city hall", "esplanade", "suntec", "funan", "raffles city", "clarke quay", "boat quay", "promenade", "marina square"],
  },
  {
    id: "old_airport_road",
    label: "Old Airport Road",
    mrtName: "Dakota MRT",
    lat: 1.3081,
    lng: 103.8858,
    aliases: ["old airport", "dakota", "mountbatten", "kallang", "paya lebar", "geylang"],
  },
  {
    id: "tampines",
    label: "Tampines",
    mrtName: "Tampines MRT",
    lat: 1.3533,
    lng: 103.9452,
    aliases: ["tampines", "east", "pasir ris", "bedok", "simei"],
  },
  {
    id: "jurong_east",
    label: "Jurong East",
    mrtName: "Jurong East MRT",
    lat: 1.3329,
    lng: 103.7436,
    aliases: ["jurong", "jurong east", "west", "jem", "westgate", "clementi", "buona vista"],
  },
  {
    id: "woodlands",
    label: "Woodlands",
    mrtName: "Woodlands MRT",
    lat: 1.4369,
    lng: 103.7865,
    aliases: ["woodlands", "north", "yishun", "sembawang", "admiralty"],
  },
  {
    id: "bishan",
    label: "Bishan / AMK",
    mrtName: "Bishan MRT",
    lat: 1.3513,
    lng: 103.8482,
    aliases: ["bishan", "ang mo kio", "amk", "toa payoh", "serangoon", "nex"],
  },
];

export const DEFAULT_SG_ZONE = SG_ZONES[0]; // Bugis

export function resolveSgZone(locationText?: string | null, decisionZoneId?: string | null): SgZone {
  if (locationText) {
    const normalized = locationText.toLowerCase().trim();
    const match = SG_ZONES.find(
      (z) =>
        z.id === normalized ||
        z.label.toLowerCase().includes(normalized) ||
        z.aliases.some((alias) => normalized.includes(alias) || alias.includes(normalized))
    );
    if (match) return match;
  }

  if (decisionZoneId && decisionZoneId !== "other" && decisionZoneId !== "unspecified") {
    const byId = SG_ZONES.find((z) => z.id === decisionZoneId);
    if (byId) return byId;
  }

  return DEFAULT_SG_ZONE;
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function estimateWalkMins(distanceKm: number): number {
  return Math.max(2, Math.round((distanceKm / 4.5) * 60));
}

export function buildGoogleMapsPlaceUrl(name: string, address?: string, lat?: number, lng?: number): string {
  const query = address ? `${name}, ${address}, Singapore` : `${name}, Singapore`;
  if (lat && lng && !address) {
    return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export function buildWalkingDirectionsUrl(
  destName: string,
  destLat: number,
  destLng: number,
  originMrt?: string
): string {
  const params = new URLSearchParams({
    api: "1",
    destination: `${destLat},${destLng}`,
    travelmode: "walking",
  });
  if (originMrt) {
    params.set("origin", `${originMrt}, Singapore`);
  }
  if (!destLat || !destLng) {
    params.set("destination", `${destName}, Singapore`);
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function buildStreetViewUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat},${lng}`;
}
