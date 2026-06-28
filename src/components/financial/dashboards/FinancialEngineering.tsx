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
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
} from 'recharts';

interface Props {
  data: AnnualData;
  periods: YearlyData[];
}

export default function FinancialEngineering({ data }: Props) {
  const isValueCreating = data.returnOnCapital > data.wacc;

  return (
    <div className="fade-in space-y-4">
      {/* Top Row: ROCE vs WACC + Interest Coverage + Debt Pie */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="fin-card">
          <div className="fin-card-header">
            <h5 className="fin-card-title">خلق ارزش (ROCE vs WACC)</h5>
          </div>
          <div className="fin-card-body">
            <ValueCreationChart roce={data.returnOnCapital} wacc={data.wacc} />
            <div className="text-center mt-3">
              <span
                className="font-bold"
                style={{ color: isValueCreating ? 'var(--c-green)' : 'var(--c-red)' }}
              >
                ROCE ({data.returnOnCapital}%)
              </span>
              <span className="text-[var(--text-sub)] mx-2">{isValueCreating ? '>' : '<'}</span>
              <span className="font-bold" style={{ color: 'var(--c-yellow)' }}>
                WACC ({data.wacc}%)
              </span>
              <p className="text-xs text-[var(--text-sub)] mt-1">
                {isValueCreating
                  ? 'شرکت در حال خلق ارزش اقتصادی است.'
                  : 'شرکت ارزش اقتصادی تخریب می‌کند.'}
              </p>
            </div>
          </div>
        </div>

        <div className="fin-card">
          <div className="fin-card-header">
            <h5 className="fin-card-title">پوشش بهره</h5>
          </div>
          <div className="fin-card-body flex flex-col items-center justify-center">
            <GaugeChart value={data.interestCoverage} max={8} />
            <div
              className="text-3xl font-black mt-2"
              style={{
                color:
                  data.interestCoverage > 3
                    ? 'var(--c-green)'
                    : data.interestCoverage > 1.5
                    ? 'var(--c-yellow)'
                    : 'var(--c-red)',
              }}
            >
              {data.interestCoverage}x
            </div>
            <span className="text-xs text-[var(--text-sub)] mt-1">
              توانایی پرداخت سود وام‌ها
            </span>
          </div>
        </div>

        <div className="fin-card">
          <div className="fin-card-header">
            <h5 className="fin-card-title">ساختار بدهی</h5>
          </div>
          <div className="fin-card-body">
            <DebtPieChart
              currentDebt={data.currentDebt}
              longTermDebt={data.longTermDebtValue}
            />
          </div>
        </div>
      </div>

      {/* Leverage Trend */}
      <div className="fin-card">
        <div className="fin-card-header">
          <h5 className="fin-card-title">روند اهرم مالی (D/E Ratio)</h5>
        </div>
        <div className="fin-card-body">
          <LeverageTrendChart history={data.leverageHistory} />
        </div>
      </div>
    </div>
  );
}

function ValueCreationChart({ roce, wacc }: { roce: number; wacc: number }) {
  const chartData = [
    { name: 'WACC (هزینه سرمایه)', value: wacc, color: '#fbbf24' },
    { name: 'ROCE (بازده سرمایه)', value: roce, color: '#34d399' },
  ];

  return (
    <ResponsiveContainer width="100%" height={250}>
      <BarChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="4 4" stroke="#334155" />
        <XAxis
          dataKey="name"
          tick={{ fill: '#94a3b8', fontSize: 11 }}
          axisLine={{ stroke: '#475569' }}
        />
        <YAxis tick={{ fill: '#94a3b8', fontSize: 12 }} unit="%" />
        <Tooltip
          contentStyle={{
            background: '#1e293b',
            border: '1px solid #334155',
            borderRadius: 8,
            color: '#f8fafc',
          }}
          formatter={(value: number) => [value + '%', '']}
        />
        <Bar dataKey="value" radius={[4, 4, 0, 0]} barSize={48}>
          {chartData.map((entry, index) => (
            <Cell key={index} fill={entry.color} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

function GaugeChart({ value, max }: { value: number; max: number }) {
  const pct = Math.min(value / max, 1);
  const angle = -135 + pct * 270;
  const radius = 80;
  const cx = 100;
  const cy = 90;

  // Create arc path
  const startAngle = (-135 * Math.PI) / 180;
  const endAngle = (angle * Math.PI) / 180;
  const x1 = cx + radius * Math.cos(startAngle);
  const y1 = cy + radius * Math.sin(startAngle);
  const x2 = cx + radius * Math.cos(endAngle);
  const y2 = cy + radius * Math.sin(endAngle);
  const largeArc = pct > 0.5 ? 1 : 0;

  const color =
    value > 3 ? 'var(--c-green)' : value > 1.5 ? 'var(--c-yellow)' : 'var(--c-red)';

  return (
    <svg viewBox="0 0 200 120" className="w-full max-w-[250px]">
      {/* Background arc */}
      <path
        d={`M ${cx + radius * Math.cos((-135 * Math.PI) / 180)} ${cy + radius * Math.sin((-135 * Math.PI) / 180)} A ${radius} ${radius} 0 1 1 ${cx + radius * Math.cos((135 * Math.PI) / 180)} ${cy + radius * Math.sin((135 * Math.PI) / 180)}`}
        fill="none"
        stroke="#334155"
        strokeWidth={12}
        strokeLinecap="round"
      />
      {/* Value arc */}
      {pct > 0.01 && (
        <path
          d={`M ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2}`}
          fill="none"
          stroke={color}
          strokeWidth={12}
          strokeLinecap="round"
          style={{ filter: `drop-shadow(0 0 6px ${color})` }}
        />
      )}
    </svg>
  );
}

function DebtPieChart({
  currentDebt,
  longTermDebt,
}: {
  currentDebt: number;
  longTermDebt: number;
}) {
  const data = [
    { name: 'بدهی جاری', value: currentDebt / 1000, color: '#f87171' },
    { name: 'بدهی بلندمدت', value: longTermDebt / 1000, color: '#38bdf8' },
  ];

  return (
    <div>
      <ResponsiveContainer width="100%" height={180}>
        <PieChart>
          <Pie
            data={data}
            cx="50%"
            cy="50%"
            innerRadius={40}
            outerRadius={65}
            paddingAngle={3}
            dataKey="value"
            nameKey="name"
            stroke="none"
          >
            {data.map((entry, index) => (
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
            formatter={(value: number) => [value.toFixed(1) + ' همت', '']}
          />
        </PieChart>
      </ResponsiveContainer>
      <div className="space-y-2 mt-2">
        {data.map((d, i) => (
          <div key={i} className="flex justify-between text-sm">
            <span className="text-[var(--text-sub)]">{d.name}:</span>
            <span className="text-white font-bold">{d.value.toFixed(1)} همت</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function LeverageTrendChart({ history }: { history: { year: string; deRatio: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={280}>
      <AreaChart data={history} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="4 4" stroke="#334155" />
        <XAxis dataKey="year" tick={{ fill: '#94a3b8', fontSize: 12 }} axisLine={{ stroke: '#475569' }} />
        <YAxis tick={{ fill: '#94a3b8', fontSize: 12 }} domain={[0, 'auto']} />
        <Tooltip
          contentStyle={{
            background: '#1e293b',
            border: '1px solid #334155',
            borderRadius: 8,
            color: '#f8fafc',
          }}
          formatter={(value: number) => [value.toFixed(2), 'D/E Ratio']}
        />
        <Area
          type="monotone"
          dataKey="deRatio"
          name="D/E Ratio"
          stroke="#a78bfa"
          strokeWidth={3}
          fill="#a78bfa"
          fillOpacity={0.15}
          dot={{ fill: '#a78bfa', r: 5, strokeWidth: 2, stroke: '#1e293b' }}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}