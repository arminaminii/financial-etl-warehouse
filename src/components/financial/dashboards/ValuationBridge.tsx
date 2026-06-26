'use client';

import { AnnualData, YearlyData } from '@/lib/financial-types';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
  ReferenceLine,
} from 'recharts';

interface Props {
  data: AnnualData;
  periods: YearlyData[];
}

export default function ValuationBridge({ data }: Props) {
  const bridgeData = [
    { name: 'مانده ابتدای دوره', value: data.beginningCash, fill: '#38bdf8' },
    { name: 'جریان عملیاتی', value: data.operatingCash, fill: '#34d399' },
    { name: 'سرمایه‌گذاری', value: data.capitalExpenditure, fill: '#f87171' },
    { name: 'تامین مالی', value: data.financingActivities, fill: '#f87171' },
    { name: 'مانده پایان دوره', value: data.endingCash, fill: '#38bdf8' },
  ];

  // Build waterfall-style chart data
  let running = 0;
  const chartData = bridgeData.map((item, index) => {
    if (index === 0) {
      running = item.value;
      return { name: item.name, base: 0, value: item.value, fill: item.fill, display: item.value };
    } else if (index === bridgeData.length - 1) {
      return { name: item.name, base: 0, value: item.value, fill: item.fill, display: item.value };
    } else {
      const newVal = running + item.value;
      const result = {
        name: item.name,
        base: item.value > 0 ? running : newVal,
        value: Math.abs(item.value),
        fill: item.fill,
        display: item.value,
      };
      running = newVal;
      return result;
    }
  });

  return (
    <div className="fade-in">
      <div className="fin-card">
        <div className="fin-card-header">
          <h5 className="fin-card-title">ارزش‌گذاری (Cash Bridge)</h5>
          <span className="text-xs text-[var(--text-sub)] border border-[var(--border-fin)] px-2 py-0.5 rounded">
            واحد: همت
          </span>
        </div>
        <div className="fin-card-body">
          <ResponsiveContainer width="100%" height={450}>
            <BarChart data={chartData} margin={{ top: 20, right: 10, left: 10, bottom: 5 }}>
              <CartesianGrid strokeDasharray="4 4" stroke="#334155" />
              <XAxis
                dataKey="name"
                tick={{ fill: '#94a3b8', fontSize: 11 }}
                axisLine={{ stroke: '#475569' }}
              />
              <YAxis tick={{ fill: '#94a3b8', fontSize: 12 }} unit=" T" />
              <Tooltip
                contentStyle={{
                  background: '#1e293b',
                  border: '1px solid #334155',
                  borderRadius: 8,
                  color: '#f8fafc',
                }}
                formatter={(value: number, _name: string, props: { payload: { display: number } }) => [
                  props.payload.display.toFixed(1) + ' همت',
                  '',
                ]}
              />
              <ReferenceLine y={0} stroke="#475569" />
              <Bar dataKey="base" stackId="bridge" fill="transparent" />
              <Bar dataKey="value" stackId="bridge" radius={[4, 4, 0, 0]} barSize={50}>
                {chartData.map((entry, index) => (
                  <Cell key={index} fill={entry.fill} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>

          {/* Summary cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-4">
            <SummaryCard
              label="جریان عملیاتی"
              value={data.operatingCash}
              color="var(--c-green)"
              positive
            />
            <SummaryCard
              label="سرمایه‌گذاری"
              value={data.capitalExpenditure}
              color="var(--c-red)"
              positive={false}
            />
            <SummaryCard
              label="تامین مالی"
              value={data.financingActivities}
              color="var(--c-red)"
              positive={false}
            />
            <SummaryCard
              label="جریان نقد آزاد"
              value={data.freeCashFlow}
              color="var(--c-blue)"
              positive
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function SummaryCard({
  label,
  value,
  color,
  positive,
}: {
  label: string;
  value: number;
  color: string;
  positive: boolean;
}) {
  return (
    <div className="text-center p-3 rounded-lg" style={{ background: 'rgba(0,0,0,0.2)' }}>
      <div className="text-xs text-[var(--text-sub)]">{label}</div>
      <div className="text-xl font-black mt-1" style={{ color }}>
        {positive ? '+' : ''}
        {value.toFixed(1)}
        <small className="text-xs font-normal"> همت</small>
      </div>
    </div>
  );
}