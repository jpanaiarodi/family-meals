export default function Placeholder({ title, step }: { title: string; step: string }) {
  return (
    <section>
      <h1>{title}</h1>
      <div className="card muted">Coming in build step {step}.</div>
    </section>
  );
}
