'use client';

import { AnnualData, YearlyData, ProductSegment } from '@/lib/financial-types';

interface Props {
  data: AnnualData;
  periods: YearlyData[];
  products?: ProductSegment[];
}

export default function CommandCenter({ data, periods, products }: Props) {
  return (
    <div className="fade-in space-y-4">
      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KPICard
          label="درآمد عملیاتی"
          value={(data.revenue / 1000).toFixed(1)}
          unit="همت"
          color="blue"
          trend="+2.6% رشد"
          direction="up"
        />
        <KPICard
          label="سود خالص"
          value={(data.netProfit / 1000).toFixed(1)}
          unit="همت"
          color="red"
          trend="33% کاهش"
          direction="down"
        />
        <KPICard
          label="سود هر سهم (EPS)"
          value={data.eps.toLocaleString('fa-IR')}
          unit="ریال"
          color="yellow"
          trend="TTM"
          direction="neutral"
        />
        <KPICard
          label="امتیاز Z-Score"
          value={data.altmanZScore.toFixed(2)}
          color="green"
          trend="وضعیت ایمن"
          direction="up"
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 fin-card">
          <div className="fin-card-header">
            <h5 className="fin-card-title">روند سودآوری (۵ ساله)</h5>
            <span className="text-xs text-[var(--text-sub)] border border-[var(--border-fin)] px-2 py-0.5 rounded">
              واحد: میلیارد ریال
            </span>
          </div>
          <div className="fin-card-body">
            <ProfitTrendChart periods={periods} />
          </div>
        </div>
        <div className="fin-card">
          <div className="fin-card-header">
            <h5 className="fin-card-title">ترکیب محصولات</h5>
          </div>
          <div className="fin-card-body">
            <ProductMixChart products={products || []} />
          </div>
        </div>
      </div>

      {/* Sensitivity */}
      <div className="fin-card">
        <div className="fin-card-header">
          <h5 className="fin-card-title">تحلیل حساسیت</h5>
        </div>
        <div className="fin-card-body">
          <SensitivityAnalysis
            baseProfit={data.netProfit}
            baseCost={data.costOfGoodsSold}
          />
        </div>
      </div>
    </div>
  );
}

// KPI Card Component
function KPICard({
  label,
  value,
  unit,
  color,
  trend,
  direction,
}: {
  label: string;
  value: string;
  unit?: string;
  color: 'blue' | 'red' | 'yellow' | 'green' | 'purple';
  trend?: string;
  direction?: 'up' | 'down' | 'neutral';
}) {
  const colorMap = {
    blue: 'var(--c-blue)',
    red: 'var(--c-red)',
    yellow: 'var(--c-yellow)',
    green: 'var(--c-green)',
    purple: 'var(--c-purple)',
  };
  const trendColorMap = {
    up: 'var(--c-green)',
    down: 'var(--c-red)',
    neutral: 'var(--text-sub)',
  };
  const arrowMap = { up: '\u25B2', down: '\u25BC', neutral: '' };

  return (
    <div
      className="kpi-card"
      style={{ borderLeftWidth: 4, borderLeftColor: colorMap[color] }}
    >
      <span className="text-xs text-[var(--text-sub)] block mb-1">{label}</span>
      <div className="text-2xl font-black text-white leading-tight">
        {value}{' '}
        {unit && <small className="text-sm font-normal">{unit}</small>}
      </div>
      {trend && (
        <span
          className="text-xs font-bold inline-block mt-1 px-1.5 py-0.5 rounded"
          style={{
            color: trendColorMap[direction || 'neutral'],
            background:
              direction === 'up'
                ? 'rgba(52,211,153,0.1)'
                : direction === 'down'
                ? 'rgba(248,113,113,0.1)'
                : 'transparent',
          }}
        >
          {arrowMap[direction || 'neutral']} {trend}
        </span>
      )}
    </div>
  );
}

// Profit Trend Chart
import {
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';

function ProfitTrendChart({ periods }: { periods: YearlyData[] }) {
  const chartData = periods.map((p) => ({
    year: p.year,
    revenue: p.revenue / 1000,
    netProfit: p.netProfit / 1000,
  }));

  return (
    <ResponsiveContainer width="100%" height={300}>
      <ComposedChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="4 4" stroke="#334155" />
        <XAxis dataKey="year" tick={{ fill: '#94a3b8', fontSize: 12 }} axisLine={{ stroke: '#475569' }} />
        <YAxis tick={{ fill: '#94a3b8', fontSize: 12 }} />
        <Tooltip
          contentStyle={{
            background: '#1e293b',
            border: '1px solid #334155',
            borderRadius: 8,
            color: '#f8fafc',
          }}
          labelStyle={{ fontWeight: 700 }}
        />
        <Legend wrapperStyle={{ color: '#94a3b8', fontSize: 13 }} />
        <Bar dataKey="revenue" name="درآمد" fill="#38bdf8" radius={[4, 4, 0, 0]} barSize={32} />
        <Line
          type="monotone"
          dataKey="netProfit"
          name="سود خالص"
          stroke="#34d399"
          strokeWidth={3}
          dot={{ fill: '#34d399', r: 4 }}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

// Product Mix Chart
import { PieChart, Pie, Cell } from 'recharts';

function ProductMixChart({ products }: { products: ProductSegment[] }) {
  const total = products.reduce((s, p) => s + p.revenue, 0);

  return (
    <div className="flex flex-col items-center h-full">
      <ResponsiveContainer width="100%" height={220}>
        <PieChart>
          <Pie
            data={products}
            cx="50%"
            cy="50%"
            innerRadius={55}
            outerRadius={85}
            paddingAngle={2}
            dataKey="revenue"
            nameKey="name"
            stroke="none"
          >
            {products.map((entry, index) => (
              <Cell key={index} fill={entry.color} />
            ))}
          </Pie>
          <Tooltip
            contentStyle={{
              background: '#1e293b',
              border: '1px solid #334155',
              borderRadius: 8,
              color: '#f8fafc',
            }}
            formatter={(value: number) => [`${((value / total) * 100).toFixed(1)}%`, 'سهم']}
          />
        </PieChart>
      </ResponsiveContainer>
      <div className="text-center">
        <div className="text-xs text-[var(--text-sub)]">تولید کل</div>
        <div className="text-lg font-bold text-white">{(total / 1000).toFixed(1)} T</div>
      </div>
      <div className="w-full mt-2 space-y-1">
        {products.map((p, i) => (
          <div key={i} className="flex justify-between text-xs">
            <span style={{ color: p.color }}>{p.name}</span>
            <span className="text-[var(--text-sub)]">
              {((p.revenue / total) * 100).toFixed(0)}%
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// Sensitivity Analysis
import { useState } from 'react';

function SensitivityAnalysis({ baseProfit, baseCost }: { baseProfit: number; baseCost: number }) {
  const [sliderVal, setSliderVal] = useState(0);

  const costIncrease = baseCost * (sliderVal / 100);
  const newProfit = baseProfit - costIncrease;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      <div className="p-4 rounded-lg" style={{ background: 'rgba(0,0,0,0.2)' }}>
        <div className="flex justify-between items-center mb-3">
          <span className="text-sm text-[var(--text-sub)]">افزایش بهای تمام شده</span>
          <span className="text-white font-bold">{sliderVal}%</span>
        </div>
        <input
          type="range"
          min={0}
          max={30}
          value={sliderVal}
          onChange={(e) => setSliderVal(Number(e.target.value))}
          className="w-full h-2 rounded-lg appearance-none cursor-pointer"
          style={{ accentColor: 'var(--c-blue)' }}
        />
        <div className="flex justify-between text-xs text-[var(--text-sub)] mt-1">
          <span>0%</span>
          <span>30%</span>
        </div>
      </div>
      <div className="flex flex-col items-center justify-center">
        <div className="text-sm text-[var(--text-sub)] mb-1">تاثیر بر سود خالص</div>
        <div className="text-4xl font-black text-white">
          {Math.round(newProfit).toLocaleString('fa-IR')}
          <small className="text-lg font-normal mr-1">میلیارد ریال</small>
        </div>
        {sliderVal > 0 && (
          <div className="text-sm text-[var(--c-red)] mt-1">
            -{Math.round(costIncrease).toLocaleString('fa-IR')} (کاهش سود)
          </div>
        )}
      </div>
      <div className="md:col-span-2 p-3 rounded-lg border border-[var(--border-fin)] bg-[rgba(0,0,0,0.2)]">
        <div className="flex items-start gap-2">
          <svg className="w-4 h-4 mt-0.5 flex-shrink-0" style={{ color: 'var(--c-yellow)' }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <span className="text-xs text-[var(--text-sub)]">
            هر ۱۰٪ افزایش در بهای تمام شده، حدود ۳۲٪ سود را کاهش می‌دهد. این تحلیل بر اساس داده‌های سال جاری محاسبه شده است.
          </span>
        </div>
      </div>
    </div>
  );
}