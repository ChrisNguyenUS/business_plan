/** Skeleton while the server reads the conversations. */
export default function Loading() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <div className="h-12 w-48 animate-pulse rounded-lg bg-neutral-200/60" />
      <div className="h-10 animate-pulse rounded-[10px] bg-neutral-200/60" />
      {Array.from({ length: 6 }, (_, i) => <div key={i} className="h-16 animate-pulse rounded-xl border border-neutral-200 bg-white" />)}
    </div>
  )
}
