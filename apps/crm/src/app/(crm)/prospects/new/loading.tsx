/** Skeleton while the server reads the team (replaces the list skeleton of the parent folder). */
export default function Loading() {
  const block = 'animate-pulse rounded-xl border border-neutral-200 bg-white'
  return (
    <div className="mx-auto flex w-full max-w-[1000px] flex-col gap-6" aria-busy="true">
      <div className="h-12 w-56 animate-pulse rounded-lg bg-neutral-200/60" />
      <div className={`${block} h-72`} />
      <div className={`${block} h-56`} />
    </div>
  )
}
