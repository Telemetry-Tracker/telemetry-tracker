const DEMO_VIDEO = "/marketing/demo/telemetry-tracker-demo.mp4";
const DEMO_POSTER = "/marketing/demo/telemetry-tracker-demo.webp";

export function ProductDemo() {
  return (
    <section
      id="product-demo"
      aria-labelledby="product-demo-heading"
      className="scroll-mt-24 px-6 py-16 sm:py-24"
    >
      <div className="mx-auto max-w-4xl">
        <p className="text-sm font-medium text-muted-foreground">Product demo · 59 seconds</p>
        <h2 id="product-demo-heading" className="mt-2 text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
          From an error to an answer
        </h2>
        <p id="product-demo-description" className="mt-3 max-w-2xl text-muted-foreground">
          See how Telemetry Tracker groups repeat errors, uses source maps to make stack traces readable,
          and alerts your team.
        </p>
        <video
          aria-labelledby="product-demo-heading"
          aria-describedby="product-demo-description"
          className="mt-6 aspect-video w-full rounded-xl border border-border bg-black"
          controls
          playsInline
          preload="none"
          poster={DEMO_POSTER}
          width={1920}
          height={1080}
        >
          <source src={DEMO_VIDEO} type="video/mp4" />
        </video>
        <p className="mt-3 text-sm text-muted-foreground">
          <a className="underline underline-offset-4 hover:text-foreground" href={DEMO_VIDEO}>
            Open the demo video (MP4)
          </a>
        </p>
      </div>
    </section>
  );
}
