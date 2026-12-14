// Diagrams render after load and change the page's height when they land.
// Code that measures or scrolls the page (the ?section jump) can wait for
// the renders in flight to finish first.
const pending = new Set<Promise<unknown>>()

export const trackRender = (job: Promise<unknown>) => {
  pending.add(job)
  job.finally(() => pending.delete(job)).catch(() => {})
}

const nextPaint = () => new Promise<void>(resolve => requestAnimationFrame(() => setTimeout(resolve)))

// Resolves once every render started so far has settled and React has had a
// frame to commit the results. Gives up after `timeout` ms.
export const diagramsSettled = (timeout = 2500) =>
  Promise.race([
    Promise.allSettled([...pending]).then(nextPaint),
    new Promise<void>(resolve => setTimeout(resolve, timeout)),
  ])
