/** Skeleton while the server reads one customer (replaces the list skeleton of the parent folder). */
export default function Loading() {
  const block = 'animate-pulse rounded-xl border border-neutral-200 bg-white'
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <div className="h-5 w-24 animate-pulse rounded-lg bg-neutral-200/60" />
      <div className="h-14 w-56 animate-pulse rounded-lg bg-neutral-200/60" />
      <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-4">
          <div className={`${block} h-56`} />
          <div className={`${block} h-40`} />
        </div>
        <div className="hidden flex-col gap-4 md:flex">
          <div className={`${block} h-40`} />
          <div className={`${block} h-72`} />
        </div>
      </div>
    </div>
  )
}
