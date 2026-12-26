"use client";

import { useEffect, useRef, useState } from "react";
import { SITE_LOADER_COMPLETE_EVENT } from "@/lib/animation/site-loader";
import { CINEMATIC_SCROLL_THRESHOLD, CINEMATIC_TRANSITION_MS, HOME_CINEMATIC_EVENT, cinematicHidesHeader, type HomeCinematicPhase } from "@/lib/animation/home-cinematic";
import fallbackPoster from "../../../../public/assets/collections/austin-silver.jpg";
import styles from "./cinematic-hero.module.css";

// Static media can load without waiting for a server route to compile.
const VIDEO_URL = "/videos/icon-home-hero-hd.mp4";
const FALLBACK_VIDEO_URL = "/api/home-hero-video";
const POSTER_URL = "/videos/icon-home-hero-poster.webp";
const WHEEL_GESTURE_GAP_MS = 180;
const MAX_ENTRY_GESTURE_MS = 1200;
const RETURN_ARM_DISTANCE = 80;

export function CinematicHero() {
  const rootRef = useRef<HTMLElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const phaseRef = useRef<HomeCinematicPhase>("loading");
  const actions = useRef({ toggle: () => {}, continue: () => {} });
  const [phase, setPhase] = useState<HomeCinematicPhase>("loading");
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [videoSource, setVideoSource] = useState(VIDEO_URL);
  const [posterSource, setPosterSource] = useState(POSTER_URL);
  const [hasVideoFrame, setHasVideoFrame] = useState(false);

  useEffect(() => {
    const root = rootRef.current;
    const video = videoRef.current;
    if (!root || !video) return;
    let disposed = false;
    let transitionTimer = 0;
    let loaderDeadline = 0;
    let scrollFrame = 0;
    let playRequest = 0;
    let playPending = false;
    let playbackBlocked = false;
    let inView = true;
    let resumeWhenVisible = false;
    let userPaused = false;
    let wheelLast = 0;
    let wheelStart = 0;
    let wheelTravel = 0;
    let entryWheel = 0;
    let wheelDirection = 0;
    let entryKey: string | null = null;
    let heldKey: string | null = null;
    let touch: { id: number; x: number; y: number; entered: number } | null = null;
    let lastScrollY = window.scrollY;
    let scrollDirection = 0;
    let returnArmed = false;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const nativeScroll = window.matchMedia("(max-width: 899px), (pointer: coarse)");

    const publish = (next: HomeCinematicPhase) => {
      if (disposed) return;
      phaseRef.current = next;
      // This component owns this hydrated node; streamed header markup is
      // never mutated. The header subscribes through its own React state.
      root.dataset.cinematicPhase = next;
      setPhase(next);
      window.dispatchEvent(new CustomEvent(HOME_CINEMATIC_EVENT, { detail: { phase: next } }));
    };
    const settle = (next: () => HomeCinematicPhase) => {
      clearTimeout(transitionTimer);
      if (reduced.matches) publish(next());
      else transitionTimer = window.setTimeout(() => {
        publish(next());
        // A quick reversal can reach the hero before the collapse finishes.
        if (scrollDirection < 0) enterOnReturn();
      }, CINEMATIC_TRANSITION_MS);
    };
    // Scroll gestures control layout; looping playback never collapses the hero.
    const collapse = () => {
      if (!cinematicHidesHeader(phaseRef.current)) return;
      clearTimeout(transitionTimer);
      publish("collapsing");
      settle(() => "inline");
    };
    const playFilm = () => {
      if (video.error || disposed || playPending || phaseRef.current === "loading") return;
      if (!inView || document.hidden) { resumeWhenVisible = true; return; }
      const request = ++playRequest;
      video.muted = true;
      resumeWhenVisible = false;
      playbackBlocked = false;
      playPending = true;
      void video.play().catch((error: unknown) => {
        if (disposed || request !== playRequest || video.error) return;
        // Pausing off-screen can cancel an in-flight play without a policy rejection.
        if (error instanceof DOMException && error.name === "AbortError") return;
        playbackBlocked = true;
        collapse();
      }).finally(() => {
        playPending = false;
        if (!disposed && resumeWhenVisible && inView && !document.hidden && !userPaused) syncPlayback();
      });
    };
    const eligible = () => {
      const rect = root.getBoundingClientRect();
      return rect.top >= -32 && rect.top < window.innerHeight * .25 && rect.bottom > window.innerHeight * .6;
    };
    const canReturn = () => returnArmed && (phaseRef.current === "inline" || phaseRef.current === "completed");
    const enter = (fromReturn = false) => {
      if (nativeScroll.matches) return false;
      if ((fromReturn ? !canReturn() || reduced.matches : phaseRef.current !== "ready") || !eligible() || video.error) return false;
      returnArmed = false;
      if (!fromReturn) userPaused = false;
      if (reduced.matches) {
        publish("inline");
        playFilm();
        return false;
      }
      // Only correct the few pixels of a native scrollbar/uncancellable swipe.
      // There is no body scroll lock or ongoing scroll-position enforcement.
      const top = root.getBoundingClientRect().top;
      if (top < -1 && top >= -32) window.scrollTo({ top: window.scrollY + top, behavior: "instant" });
      publish("expanding");
      settle(() => "fullscreen");
      if (!userPaused) playFilm();
      return true;
    };
    const enterOnReturn = () => {
      if (ignored(document.activeElement) || !enter(true)) return;
      // Consume the gesture that brought the visitor back, including its
      // trackpad momentum. A fresh upward gesture reveals navigation.
      const now = performance.now();
      if (wheelDirection < 0 && now - wheelLast < WHEEL_GESTURE_GAP_MS) {
        entryWheel = -1;
        wheelStart = now;
      }
      if (touch) touch.entered = -1;
      if (heldKey) entryKey = heldKey;
    };
    const loaderComplete = () => {
      clearTimeout(loaderDeadline);
      if (phaseRef.current !== "loading") return;
      // Restored scroll positions and deep links should never pull a visitor
      // back into an intro they have already passed.
      publish(nativeScroll.matches || window.location.hash || !eligible() ? "inline" : "ready");
      lastScrollY = window.scrollY;
      returnArmed = root.getBoundingClientRect().top < -RETURN_ARM_DISTANCE;
      // Playback is independent of expansion, including restored scroll positions.
      if (!reduced.matches) playFilm();
    };
    const continuePage = () => {
      if (phaseRef.current === "ready") publish("inline");
      collapse();
      const next = document.getElementById("discover-icon") ?? root.nextElementSibling;
      next?.scrollIntoView({ behavior: reduced.matches ? "instant" : "smooth", block: "start" });
    };
    actions.current = {
      toggle: () => {
        if (video.paused) { userPaused = false; playFilm(); }
        else { userPaused = true; resumeWhenVisible = false; playRequest++; video.pause(); }
      },
      continue: continuePage,
    };

    const ignored = (target: EventTarget | null) => Boolean(document.querySelector("dialog[open]"))
      || (target instanceof Element && Boolean(target.closest(".site-header,a,button:not([data-film-interaction]),input,textarea,select,[contenteditable=true],[data-native-scroll]")));
    const onWheel = (event: WheelEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || ignored(event.target) || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1);
      if (!delta) return;
      const now = performance.now();
      if (!wheelLast || now - wheelLast > WHEEL_GESTURE_GAP_MS || Math.sign(delta) !== wheelDirection) { wheelStart = now; wheelTravel = 0; entryWheel = 0; }
      wheelLast = now;
      wheelDirection = Math.sign(delta);
      const fromReturn = canReturn() && delta < 0 && !reduced.matches;
      if (((phaseRef.current === "ready" && delta > 0) || fromReturn) && eligible()) {
        // Consume only the entry gesture, not subsequent document scrolling.
        if (!reduced.matches && event.cancelable) event.preventDefault();
        wheelTravel += Math.abs(delta);
        if (wheelTravel >= CINEMATIC_SCROLL_THRESHOLD) {
          entryWheel = enter(fromReturn) ? Math.sign(delta) : 0;
          if (entryWheel) wheelStart = now;
        }
      } else if (cinematicHidesHeader(phaseRef.current)) {
        if (Math.sign(delta) === entryWheel && now - wheelStart < MAX_ENTRY_GESTURE_MS) {
          if (event.cancelable) event.preventDefault();
          return;
        }
        collapse(); // A new gesture (or sustained deliberate scrolling) is free to continue.
      }
    };
    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1 || ignored(event.target)) { touch = null; return; }
      const finger = event.touches[0];
      if (!finger) return;
      touch = { id: finger.identifier, x: finger.clientX, y: finger.clientY, entered: 0 };
    };
    const onTouchMove = (event: TouchEvent) => {
      if (!touch || event.touches.length !== 1 || event.defaultPrevented) return;
      const finger = event.touches[0];
      if (!finger) return;
      if (finger.identifier !== touch.id) return;
      const dy = touch.y - finger.clientY;
      if (Math.abs(finger.clientX - touch.x) > Math.abs(dy)) return;
      const fromReturn = canReturn() && dy < 0 && !reduced.matches;
      if (((phaseRef.current === "ready" && dy > 0) || fromReturn) && eligible()) {
        if (!reduced.matches && event.cancelable) event.preventDefault();
        if (Math.abs(dy) >= CINEMATIC_SCROLL_THRESHOLD) touch.entered = enter(fromReturn) ? Math.sign(dy) : 0;
      } else if (cinematicHidesHeader(phaseRef.current)) {
        if (touch.entered && Math.sign(dy) === touch.entered) { if (event.cancelable) event.preventDefault(); }
        else if (Math.abs(dy) >= CINEMATIC_SCROLL_THRESHOLD) collapse();
      }
    };
    const onTouchEnd = () => { touch = null; };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { collapse(); return; }
      if ((event.key === " " || event.key === "Enter") && event.target instanceof Element && event.target.closest("[data-film-interaction]")) return;
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || ignored(event.target)) return;
      // Home/End are explicit navigation shortcuts, not cinematic gestures.
      if (["End", "Home"].includes(event.key)) {
        returnArmed = false;
        if (phaseRef.current === "ready") publish("inline");
        collapse();
        return;
      }
      if (!["ArrowDown", "PageDown", "ArrowUp", "PageUp", " "].includes(event.key)) return;
      heldKey = event.key;
      const upward = ["ArrowUp", "PageUp"].includes(event.key) || (event.key === " " && event.shiftKey);
      const fromReturn = upward && canReturn() && !reduced.matches;
      if (((phaseRef.current === "ready" && !upward) || fromReturn) && eligible()) {
        if (!reduced.matches) event.preventDefault();
        if (enter(fromReturn)) entryKey = event.key;
      } else if (cinematicHidesHeader(phaseRef.current)) {
        if (event.repeat && entryKey === event.key) event.preventDefault();
        else { entryKey = null; collapse(); }
      }
    };
    const onKeyUp = () => { entryKey = null; heldKey = null; };
    const onScroll = () => {
      if (scrollFrame) return;
      scrollFrame = requestAnimationFrame(() => {
        scrollFrame = 0;
        const delta = window.scrollY - lastScrollY;
        lastScrollY = window.scrollY;
        if (delta) scrollDirection = Math.sign(delta);
        if (phaseRef.current === "loading") return;
        const top = root.getBoundingClientRect().top;
        // Re-arm only after actually leaving the hero, not while its navigation
        // is being restored. This prevents expand/collapse oscillation at the top.
        if (top < -RETURN_ARM_DISTANCE) returnArmed = true;
        if (phaseRef.current === "ready") {
          if (top < -32) publish("inline");
          else if (top <= -CINEMATIC_SCROLL_THRESHOLD) {
            if (ignored(document.activeElement)) publish("inline");
            else enter();
          }
        } else if (cinematicHidesHeader(phaseRef.current) && top < -32) collapse();
        else if (delta < 0) enterOnReturn();
      });
    };
    const onPlaying = () => {
      if (disposed) return;
      playbackBlocked = false;
      if (!inView || document.hidden) { resumeWhenVisible = true; video.pause(); return; }
      setPlaying(true);
      setHasVideoFrame(true);
    };
    const onPause = () => { if (!disposed) setPlaying(false); };
    const onError = () => {
      if (disposed) return;
      setHasVideoFrame(false);
      setPlaying(false);
      // Retry the resolver if the static file was omitted by a deployment.
      if (video.getAttribute("src") === VIDEO_URL) {
        resumeWhenVisible = !reduced.matches && !userPaused;
        setVideoSource(FALLBACK_VIDEO_URL);
        return;
      }
      setFailed(true);
      resumeWhenVisible = false;
      video.pause();
      collapse();
      if (phaseRef.current === "loading" || phaseRef.current === "ready") publish("inline");
    };
    const syncPlayback = () => {
      if (document.hidden || !inView) {
        if (!video.paused && !video.ended) { resumeWhenVisible = !userPaused; playRequest++; video.pause(); }
      } else if ((resumeWhenVisible || !reduced.matches) && !userPaused && !playbackBlocked && !video.error && video.paused) {
        playFilm();
      }
    };
    const onMotion = () => {
      if (reduced.matches) { collapse(); resumeWhenVisible = false; playRequest++; video.pause(); }
      else syncPlayback();
    };
    const retryPlayback = (event: Event) => {
      // The film's own button handles activation, avoiding a play-then-pause race.
      if (event.target instanceof Element && event.target.closest("[data-film-interaction]")) return;
      if (playbackBlocked && inView && !userPaused && !reduced.matches) playFilm();
    };
    const observer = "IntersectionObserver" in window ? new IntersectionObserver(([entry]) => {
      inView = Boolean(entry?.isIntersecting);
      if (!inView) collapse();
      syncPlayback();
    }, { threshold: .02 }) : null;

    const removeGestureListeners = () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchEnd);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(scrollFrame);
      scrollFrame = 0;
      touch = null;
      entryKey = null;
    };

    const syncGestureListeners = () => {
      removeGestureListeners();
      clearTimeout(transitionTimer);
      returnArmed = false;
      heldKey = null;
      wheelLast = 0;
      wheelTravel = 0;
      entryWheel = 0;
      scrollDirection = 0;
      lastScrollY = window.scrollY;
      // Touch devices retain native scrolling, including momentum and browser
      // toolbar changes. The film can still be played or paused by tapping it.
      if (nativeScroll.matches) {
        if (phaseRef.current !== "loading") publish("inline");
        return;
      }
      if (cinematicHidesHeader(phaseRef.current)) publish("inline");
      window.addEventListener("wheel", onWheel, { passive: false });
      window.addEventListener("touchstart", onTouchStart, { passive: true });
      window.addEventListener("touchmove", onTouchMove, { passive: false });
      window.addEventListener("touchend", onTouchEnd, { passive: true });
      window.addEventListener("touchcancel", onTouchEnd, { passive: true });
      window.addEventListener("keydown", onKeyDown);
      window.addEventListener("keyup", onKeyUp);
      window.addEventListener("scroll", onScroll, { passive: true });
    };

    publish("loading");
    observer?.observe(root);
    window.addEventListener(SITE_LOADER_COMPLETE_EVENT, loaderComplete);
    syncGestureListeners();
    nativeScroll.addEventListener("change", syncGestureListeners);
    document.addEventListener("visibilitychange", syncPlayback);
    window.addEventListener("pointerup", retryPlayback, { passive: true });
    window.addEventListener("keydown", retryPlayback);
    reduced.addEventListener("change", onMotion);
    video.addEventListener("playing", onPlaying);
    video.addEventListener("pause", onPause);
    video.addEventListener("error", onError);
    video.addEventListener("loadeddata", syncPlayback);
    const loader = document.querySelector<HTMLElement>("[data-site-loader]");
    if (!loader || loader.dataset.state === "hidden") loaderComplete();
    else loaderDeadline = window.setTimeout(loaderComplete, 6000);
    if (video.error) onError();

    return () => {
      disposed = true;
      playRequest++;
      clearTimeout(transitionTimer);
      clearTimeout(loaderDeadline);
      cancelAnimationFrame(scrollFrame);
      observer?.disconnect();
      window.removeEventListener(SITE_LOADER_COMPLETE_EVENT, loaderComplete);
      removeGestureListeners();
      nativeScroll.removeEventListener("change", syncGestureListeners);
      document.removeEventListener("visibilitychange", syncPlayback);
      window.removeEventListener("pointerup", retryPlayback);
      window.removeEventListener("keydown", retryPlayback);
      reduced.removeEventListener("change", onMotion);
      video.removeEventListener("playing", onPlaying);
      video.removeEventListener("pause", onPause);
      video.removeEventListener("error", onError);
      video.removeEventListener("loadeddata", syncPlayback);
      video.pause();
      actions.current = { toggle: () => {}, continue: () => {} };
      window.dispatchEvent(new CustomEvent(HOME_CINEMATIC_EVENT, { detail: { phase: "inline" } }));
    };
  }, []);

  return <section ref={rootRef} className={styles.hero} data-home-hero data-cinematic-hero data-cinematic-phase={phase} data-home-header-tone="dark" aria-label="ICON architectural film">
    <h1 className={styles.visuallyHidden}>ICON — World of Tile</h1>
    <div className={styles.stage}>
      <div className={styles.media}>
        <img className={styles.errorPoster} src={posterSource} onError={() => setPosterSource(fallbackPoster.src)} alt="ICON architectural surfaces" width={1280} height={720} fetchPriority="high" />
        <video ref={videoRef} className={styles.video} style={{ opacity: hasVideoFrame && !failed ? 1 : 0 }} src={videoSource} poster={posterSource} preload="auto" loop muted playsInline disablePictureInPicture aria-label="ICON surfaces, an architectural film" />
        {!failed && phase !== "loading" && phase !== "completed" && <button data-film-interaction className={styles.filmInteraction} type="button" aria-label={playing ? "Pause film" : "Play film"} onClick={() => actions.current.toggle()} />}
        <button className={styles.skip} type="button" onClick={() => actions.current.continue()}>Skip film</button>
      </div>
    </div>
  </section>;
}
