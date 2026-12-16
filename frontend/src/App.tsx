export function App() {
  return (
    <main className="min-h-screen bg-canvas p-8 text-ink-primary">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="border-b border-hairline pb-4">
          <p className="font-mono text-xs uppercase tracking-widest text-ink-muted">
            ExamSched · Đề tài 20 · VJU-VNU
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">
            Exam Timetabling &amp; Room Allocation Engine
          </h1>
        </header>
        <section className="rounded-lg border border-hairline bg-canvas-soft p-6">
          <p className="text-sm text-ink-secondary">
            Environment initialized. Ready for conflict graph coloring, Kempe-chain optimization,
            Edmonds-Karp Min-Cut diagnostics, and Hopcroft-Karp room assignment.
          </p>
        </section>
      </div>
    </main>
  )
}

export default App
