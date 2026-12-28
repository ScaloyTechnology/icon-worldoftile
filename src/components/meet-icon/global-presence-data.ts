import { companyContact } from "@/content/company";
import type { ContactUnit } from "@/types/contact-settings";

export type GlobalPresenceUnit = ContactUnit & Readonly<{
  displayName: string;
  secondaryLabel?: string;
  coordinates: readonly [latitude: number, longitude: number];
}>;

// Coordinates match the Google Maps places identified by the supplied share
// links (verified 2026-12-29). Keep this globe directory independent of older
// saved contact settings, which may still contain only the original three units.
const verifiedLocations: readonly GlobalPresenceUnit[] = [
  {
    ...companyContact.units.find((unit) => unit.id === "icon-granito")!,
    displayName: "ICON Granito",
    mapUrl: "https://share.google/5paXHMWQugRDKudMX",
    coordinates: [22.8350833, 70.8688517],
  },
  {
    ...companyContact.units.find((unit) => unit.id === "acecon-vitrified")!,
    displayName: "Acecon Unit",
    secondaryLabel: "ICON Marketing Unit",
    mapUrl: "https://share.google/Ednx4PjxtvkOBip4t",
    coordinates: [22.7232014, 70.9869773],
  },
  {
    ...companyContact.units.find((unit) => unit.id === "duracon-vitrified")!,
    displayName: "Duracon Unit",
    mapUrl: "https://share.google/i1IXSHS3VrZnQgC6S",
    coordinates: [22.7435962, 70.9509434],
  },
  {
    id: "avlon-ceramic",
    number: "04",
    name: "AVLON CERAMIC PVT. LTD.",
    displayName: "Avlon Unit",
    addressLines: ["Old Ghuntu Road,", "Mahendranagar,", "Morbi - 363 642,", "Gujarat,", "INDIA"],
    mapUrl: "https://share.google/5V3ZQwUHMlk37r3eq",
    coordinates: [22.8338583, 70.8735614],
  },
  {
    id: "eracon-vitrified",
    number: "05",
    name: "ERACON VITRIFIED PVT. LTD.",
    displayName: "Eracon Unit",
    addressLines: ["8-A National Highway,", "Matel Road,", "Morbi - 363 623,", "Gujarat,", "INDIA"],
    mapUrl: "https://share.google/8rWHonphip3JOSWv1",
    coordinates: [22.7274337, 70.9728062],
  },
  {
    id: "venice-ceramics",
    number: "06",
    name: "VENICE CERAMICS",
    displayName: "Venice Unit",
    addressLines: ["8-A National Highway,", "Makansar - 363 642,", "Gujarat,", "INDIA"],
    mapUrl: "https://share.google/sjloxbBPWBE4EtqG8",
    coordinates: [22.750986, 70.9277452],
  },
];

export function globalPresenceUnits(units: readonly ContactUnit[]): GlobalPresenceUnit[] {
  return verifiedLocations.map((location) => {
    const configuredUnit = units.find((unit) => unit.id === location.id);
    return {
      ...location,
      name: configuredUnit?.name ?? location.name,
      addressLines: configuredUnit?.addressLines ?? location.addressLines,
    };
  });
}

// The GLB's globe has north on +Y, Greenwich on +X and east toward -Z.
// Its embedded UVs were checked against the supplied Earth texture.
export function geoToGlobePosition(latitude: number, longitude: number, radius = 1) {
  const lat = latitude * Math.PI / 180;
  const lon = longitude * Math.PI / 180;
  return [
    radius * Math.cos(lat) * Math.cos(lon),
    radius * Math.sin(lat),
    -radius * Math.cos(lat) * Math.sin(lon),
  ] as const;
}

export function facingAngles(latitude: number, longitude: number) {
  return {
    tilt: latitude * Math.PI / 180,
    spin: -(longitude + 90) * Math.PI / 180,
  };
}
