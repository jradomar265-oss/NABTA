export type StripStat = { label: string; value: React.ReactNode; note?: string };

/** The few numbers a teacher reads first, in one band. */
export function StatStrip({ stats }: { stats: StripStat[] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-6 rounded-xl bg-forest-700 p-5 text-white sm:p-6 lg:grid-cols-4">
      {stats.map((stat) => (
        <div className="flex flex-col" key={stat.label}>
          <dt className="text-sm text-white/85">{stat.label}</dt>
          <dd className="mt-1 text-3xl font-medium tabular-nums">{stat.value}</dd>
          {stat.note ? <dd className="mt-1 text-xs leading-5 text-white/80">{stat.note}</dd> : null}
        </div>
      ))}
    </dl>
  );
}
