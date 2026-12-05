// Shown while a job runs. The bar moves without a known end, the text says what is happening.
export function Progress({ title, text }: { title: string; text: string }) {
  return (
    <div className="progress" role="status" aria-live="polite">
      <div className="progress-top"><span className="progress-dot" aria-hidden="true"></span><b>{title}</b></div>
      <div className="progress-bar" aria-hidden="true"><i></i></div>
      <p>{text}</p>
    </div>
  )
}
