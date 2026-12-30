import { Line, LineChart } from 'recharts';
import { ChartContainer } from '@/components/ui/chart';

/** The line along the bottom edge of a KpiCard, from one side of the card to the other. */
export default function KpiTrend({ counts }: { counts: number[] }) {
  return (
    <ChartContainer
      config={{ count: { color: 'var(--chart-1)' } }}
      className="aspect-auto size-full"
    >
      <LineChart
        data={counts.map((count) => ({ count }))}
        // A count of 0 stays clear of the card's bottom line and round corners.
        margin={{ top: 3, right: 0, bottom: 6, left: 0 }}
        accessibilityLayer={false}
      >
        <Line
          dataKey="count"
          type="monotone"
          stroke="var(--color-count)"
          strokeWidth={2}
          dot={false}
        />
      </LineChart>
    </ChartContainer>
  );
}
