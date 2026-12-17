/** Skeleton while the server reads and counts. */
export default function Loading() {
  const block = 'animate-pulse rounded-xl border border-neutral-200 bg-white'
  return (
    <div className="flex flex-col gap-5" aria-busy="true">
      <div className="h-12 w-64 animate-pulse rounded-lg bg-neutral-200/60" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }, (_, i) => <div key={i} className={`${block} h-28`} />)}
      </div>
      <div className="grid gap-5 lg:grid-cols-2 2xl:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => <div key={i} className={`${block} h-64`} />)}
      </div>
      <div className={`${block} h-24`} />
      <div className="grid gap-5">
        <div className={`${block} h-72`} />
        <div className={`${block} h-72`} />
      </div>
    </div>
  )
}
