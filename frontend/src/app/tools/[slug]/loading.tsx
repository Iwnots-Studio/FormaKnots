export default function ToolLoading() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="animate-pulse space-y-6">
        <div className="h-28 rounded-2xl bg-slate-200 dark:bg-slate-800" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="h-64 rounded-xl bg-slate-200 lg:col-span-7 dark:bg-slate-800" />
          <div className="h-64 rounded-xl bg-slate-200 lg:col-span-5 dark:bg-slate-800" />
        </div>
      </div>
    </div>
  );
}
