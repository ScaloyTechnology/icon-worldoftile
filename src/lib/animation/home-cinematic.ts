/** Shared only by the homepage film and the existing header. */
export const HOME_CINEMATIC_EVENT = "icon:home-cinematic-state";
export type HomeCinematicPhase = "loading" | "ready" | "expanding" | "fullscreen" | "collapsing" | "inline" | "completed";
export const CINEMATIC_SCROLL_THRESHOLD = 24;
export const CINEMATIC_TRANSITION_MS = 700;
export const cinematicHidesHeader = (phase: string | undefined) => phase === "expanding" || phase === "fullscreen";
