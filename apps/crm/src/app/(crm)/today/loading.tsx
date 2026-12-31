/** Skeleton while the server reads today's customers. */
export default function Loading() {
  const block = 'animate-pulse rounded-xl border border-neutral-200 bg-white'
  return (
    <div className="flex flex-col gap-5" aria-busy="true">
      <div className="h-12 w-48 animate-pulse rounded-lg bg-neutral-200/60" />
      <div className={`${block} h-40`} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => <div key={i} className={`${block} h-16 md:h-20`} />)}
      </div>
      <div className={`${block} h-72`} />
    </div>
  )
}
