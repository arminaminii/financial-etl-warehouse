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

export default function PnLWaterfall({ data }: Props) {
  const grossProfit = data.revenue - data.costOfGoodsSold;
  const costPct = ((data.costOfGoodsSold / data.revenue) * 100).toFixed(1);
  const grossPct = ((grossProfit / data.revenue) * 100).toFixed(1);
  const opexPct = ((data.operatingExpenses / data.revenue) * 100).toFixed(1);
  const finexPct = ((data.financialExpenses / data.revenue) * 100).toFixed(1);
  const netPct = ((data.netProfit / data.revenue) * 100).toFixed(1);

  return (
    <div className="fade-in grid grid-cols-1 lg:grid-cols-3 gap-4">
      <div className="lg:col-span-2 fin-card">
        <div className="fin-card-header">
          <h5 className="fin-card-title">آبشار سود (Waterfall Analysis)</h5>
        </div>
        <div className="fin-card-body">
          <WaterfallChart data={data} />
        </div>
      </div>
      <div className="fin-card">
        <div className="fin-card-header">
          <h5 className="fin-card-title">آنالیز عمودی</h5>
        </div>
        <div className="fin-card-body">
          <VerticalAnalysis
            costPct={costPct}
            grossPct={grossPct}
            opexPct={opexPct}
            finexPct={finexPct}
            netPct={netPct}
          />
        </div>
      </div>
    </div>
  );
}

function WaterfallChart({ data }: { data: AnnualData }) {
  const grossProfit = data.revenue - data.costOfGoodsSold;
  const items = [
    { name: 'درآمد', value: data.revenue, type: 'total' as const },
    { name: 'بهای تمام شده', value: -data.costOfGoodsSold, type: 'decrease' as const },
    { name: 'سود ناخالص', value: grossProfit, type: 'total' as const },
    { name: 'هزینه عملیاتی', value: -data.operatingExpenses, type: 'decrease' as const },
    { name: 'هزینه مالی', value: -data.financialExpenses, type: 'decrease' as const },
    { name: 'سود خالص', value: data.netProfit, type: 'total' as const },
  ];

  // For waterfall, we need invisible base + visible bar
  const chartData = [];
  let running = 0;
  for (const item of items) {
    if (item.type === 'total') {
      chartData.push({
        name: item.name,
        base: 0,
        value: item.value,
        display: item.value / 1000,
        isTotal: true,
      });
      running = item.value;
    } else {
      chartData.push({
        name: item.name,
        base: (running + item.value) / 1000,
        value: Math.abs(item.value) / 1000,
        display: item.value / 1000,
        isTotal: false,
      });
      running += item.value;
    }
  }

  return (
    <ResponsiveContainer width="100%" height={420}>
      <BarChart data={chartData} margin={{ top: 20, right: 10, left: 10, bottom: 5 }}>
        <CartesianGrid strokeDasharray="4 4" stroke="#334155" />
        <XAxis
          dataKey="name"
          tick={{ fill: '#94a3b8', fontSize: 12 }}
          axisLine={{ stroke: '#475569' }}
        />
        <YAxis
          tick={{ fill: '#94a3b8', fontSize: 12 }}
          label={{ value: 'همت', position: 'insideTopLeft', fill: '#94a3b8', fontSize: 12 }}
        />
        <Tooltip
          contentStyle={{
            background: '#1e293b',
            border: '1px solid #334155',
            borderRadius: 8,
            color: '#f8fafc',
          }}
          formatter={(value: number, name: string, props: { payload: { display: number } }) => [
            props.payload.display.toFixed(1) + ' همت',
            '',
          ]}
          labelStyle={{ fontWeight: 700 }}
        />
        <ReferenceLine y={0} stroke="#475569" />
        {/* Invisible base */}
        <Bar dataKey="base" stackId="stack" fill="transparent" />
        {/* Visible value */}
        <Bar dataKey="value" stackId="stack" radius={[4, 4, 0, 0]}>
          {chartData.map((entry, index) => (
            <Cell
              key={index}
              fill={
                entry.isTotal
                  ? entry.name === 'سود خالص' || entry.name === 'سود ناخالص'
                    ? '#34d399'
                    : '#38bdf8'
                  : '#f87171'
              }
            />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

function VerticalAnalysis({
  costPct,
  grossPct,
  opexPct,
  finexPct,
  netPct,
}: {
  costPct: string;
  grossPct: string;
  opexPct: string;
  finexPct: string;
  netPct: string;
}) {
  const rows = [
    { label: 'درآمد', value: '100%', color: 'text-white', bold: false },
    { label: 'بهای تمام شده', value: costPct + '%', color: 'text-[var(--c-red)]', bold: false },
    { label: 'سود ناخالص', value: grossPct + '%', color: 'text-[var(--c-yellow)]', bold: false },
    { label: 'هزینه عملیاتی', value: opexPct + '%', color: 'text-[var(--c-red)]', bold: false },
    { label: 'هزینه مالی', value: finexPct + '%', color: 'text-[var(--c-red)]', bold: false },
    { label: 'سود خالص', value: netPct + '%', color: 'text-[var(--c-green)]', bold: true },
  ];

  return (
    <table className="w-full text-sm">
      <tbody>
        {rows.map((row, i) => (
          <tr
            key={i}
            className={
              row.bold ? 'border-t border-[var(--border-fin)]' : ''
            }
          >
            <td className={`py-2.5 ${row.color} ${row.bold ? 'font-bold' : ''}`}>
              {row.label}
            </td>
            <td
              className={`py-2.5 text-left ${row.color} ${row.bold ? 'font-bold' : ''}`}
            >
              {row.value}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}