/** Keep route streaming in the document flow; SiteLoader owns first arrival. */
export default function Loading() {
  return <main id="main" data-route-pending aria-busy="true" style={{ minHeight: "60svh", padding: "clamp(2rem,8vw,8rem)" }}>
    <span className="sr-only" role="status">Loading page</span>
    <div aria-hidden="true" style={{ height: "2rem", width: "min(70%,24rem)", background: "var(--icon-ivory,#ece9e4)", marginBottom: "2rem" }} />
    <div aria-hidden="true" style={{ height: "35svh", background: "var(--icon-ivory,#ece9e4)" }} />
  </main>;
}
