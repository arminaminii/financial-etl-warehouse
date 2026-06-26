'use client';

import { AnnualData, YearlyData } from '@/lib/financial-types';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
} from 'recharts';

interface Props {
  data: AnnualData;
  periods: YearlyData[];
}

export default function WorkingCapital({ data }: Props) {
  return (
    <div className="fade-in grid grid-cols-1 lg:grid-cols-3 gap-4">
      <div className="lg:col-span-2 fin-card">
        <div className="fin-card-header">
          <h5 className="fin-card-title">چرخه تبدیل نقد (CCC)</h5>
        </div>
        <div className="fin-card-body">
          <CCCTrendChart cccHistory={data.cccHistory} />
        </div>
      </div>
      <div className="fin-card">
        <div className="fin-card-header">
          <h5 className="fin-card-title">نسبت‌های نقدینگی</h5>
        </div>
        <div className="fin-card-body">
          <LiquidityBars currentRatio={data.currentRatio} quickRatio={data.quickRatio} />
        </div>
      </div>

      {/* Working Capital Details */}
      <div className="lg:col-span-3 fin-card">
        <div className="fin-card-header">
          <h5 className="fin-card-title">جزئیات سرمایه در گردش</h5>
        </div>
        <div className="fin-card-body">
          <WCDetails data={data} />
        </div>
      </div>
    </div>
  );
}

function CCCTrendChart({ cccHistory }: { cccHistory: { year: string; days: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={350}>
      <LineChart data={cccHistory} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="4 4" stroke="#334155" />
        <XAxis dataKey="year" tick={{ fill: '#94a3b8', fontSize: 12 }} axisLine={{ stroke: '#475569' }} />
        <YAxis tick={{ fill: '#94a3b8', fontSize: 12 }} unit=" روز" />
        <Tooltip
          contentStyle={{
            background: '#1e293b',
            border: '1px solid #334155',
            borderRadius: 8,
            color: '#f8fafc',
          }}
          formatter={(value: number) => [value + ' روز', 'دوره تبدیل نقد']}
        />
        <Line
          type="monotone"
          dataKey="days"
          stroke="#fbbf24"
          strokeWidth={3}
          dot={{ fill: '#fbbf24', r: 5, strokeWidth: 2, stroke: '#1e293b' }}
          activeDot={{ r: 7 }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

function LiquidityBars({ currentRatio, quickRatio }: { currentRatio: number; quickRatio: number }) {
  const data = [
    { name: 'نسبت جاری', value: currentRatio, color: '#34d399', target: 1.5 },
    { name: 'نسبت آنی', value: quickRatio, color: '#38bdf8', target: 1.0 },
  ];

  return (
    <div className="space-y-6 mt-4">
      {data.map((item, i) => (
        <div key={i}>
          <div className="flex justify-between items-center mb-2">
            <span className="text-sm text-[var(--text-sub)]">{item.name}</span>
            <span className="text-xl font-black" style={{ color: item.color }}>
              {item.value.toFixed(2)}
            </span>
          </div>
          <div className="w-full h-3 rounded-full" style={{ background: '#334155' }}>
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${Math.min((item.value / 2) * 100, 100)}%`,
                background: item.color,
              }}
            />
          </div>
          <div className="flex justify-between text-xs text-[var(--text-sub)] mt-1">
            <span>0</span>
            <span>استاندارد: {item.target}</span>
            <span>2.0</span>
          </div>
        </div>
      ))}
    </div>
  );
}

function WCDetails({ data }: { data: AnnualData }) {
  const metrics = [
    { label: 'دوره وصول مطالبات', value: data.daysReceivable, unit: 'روز', icon: 'clock' },
    { label: 'دوره نگهداری موجودی', value: data.daysInventory, unit: 'روز', icon: 'package' },
    { label: 'دوره پرداخت بدهی', value: Math.abs(data.daysPayable), unit: 'روز', icon: 'credit' },
    { label: 'چرخه تبدیل نقد', value: data.cashConversionCycle, unit: 'روز', icon: 'cycle' },
  ];

  const iconPaths: Record<string, string> = {
    clock: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z',
    package: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4',
    credit: 'M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z',
    cycle: 'M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15',
  };

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      {metrics.map((m, i) => (
        <div key={i} className="text-center p-4 rounded-lg" style={{ background: 'rgba(0,0,0,0.2)' }}>
          <svg
            className="w-8 h-8 mx-auto mb-2"
            style={{ color: 'var(--c-blue)' }}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={1.5}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d={iconPaths[m.icon]} />
          </svg>
          <div className="text-2xl font-black text-white">{m.value}</div>
          <div className="text-xs text-[var(--text-sub)]">{m.label}</div>
        </div>
      ))}
    </div>
  );
}