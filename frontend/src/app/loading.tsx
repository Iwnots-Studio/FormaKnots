export default function Loading() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="animate-pulse space-y-6">
        <div className="h-10 w-72 rounded-lg bg-slate-200 dark:bg-slate-800" />
        <div className="h-56 w-full rounded-xl bg-slate-200 dark:bg-slate-800" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="h-28 rounded-xl bg-slate-200 dark:bg-slate-800" />
          <div className="h-28 rounded-xl bg-slate-200 dark:bg-slate-800" />
          <div className="h-28 rounded-xl bg-slate-200 dark:bg-slate-800" />
        </div>
      </div>
    </div>
  );
}
