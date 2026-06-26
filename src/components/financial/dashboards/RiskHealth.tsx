'use client';

import { AnnualData, YearlyData } from '@/lib/financial-types';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  Legend,
} from 'recharts';

interface Props {
  data: AnnualData;
  periods: YearlyData[];
}

export default function RiskHealth({ data }: Props) {
  const zStatus =
    data.altmanZScore > 2.99
      ? { text: 'وضعیت ایمن', color: 'var(--c-green)' }
      : data.altmanZScore > 1.81
      ? { text: 'منطقه خاکستری', color: 'var(--c-yellow)' }
      : { text: 'خطر ورشکستگی', color: 'var(--c-red)' };

  return (
    <div className="fade-in grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* Z-Score Trend */}
      <div className="fin-card">
        <div className="fin-card-header">
          <h5 className="fin-card-title">روند Z-Score آلتمن</h5>
          <span
            className="text-xs font-bold px-2 py-0.5 rounded"
            style={{
              color: zStatus.color,
              background: `${zStatus.color}15`,
              border: `1px solid ${zStatus.color}33`,
            }}
          >
            {zStatus.text}
          </span>
        </div>
        <div className="fin-card-body">
          <ZScoreChart history={data.zScoreHistory} current={data.altmanZScore} />
        </div>
      </div>

      {/* Health Radar */}
      <div className="fin-card">
        <div className="fin-card-header">
          <h5 className="fin-card-title">رادار سلامت مالی</h5>
        </div>
        <div className="fin-card-body">
          <HealthRadar
            company={data.healthScores}
            industry={data.industryHealthScores}
          />
        </div>
      </div>

      {/* Z-Score Components */}
      <div className="lg:col-span-2 fin-card">
        <div className="fin-card-header">
          <h5 className="fin-card-title">اجزای مدل آلتمن</h5>
        </div>
        <div className="fin-card-body">
          <ZScoreComponents data={data} />
        </div>
      </div>
    </div>
  );
}

function ZScoreChart({
  history,
  current,
}: {
  history: { year: string; score: number }[];
  current: number;
}) {
  // Add reference lines at 1.81 and 2.99
  return (
    <div>
      <ResponsiveContainer width="100%" height={300}>
        <AreaChart data={history} margin={{ top: 20, right: 10, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="4 4" stroke="#334155" />
          <XAxis dataKey="year" tick={{ fill: '#94a3b8', fontSize: 12 }} axisLine={{ stroke: '#475569' }} />
          <YAxis
            tick={{ fill: '#94a3b8', fontSize: 12 }}
            domain={[0, 'auto']}
          />
          <Tooltip
            contentStyle={{
              background: '#1e293b',
              border: '1px solid #334155',
              borderRadius: 8,
              color: '#f8fafc',
            }}
            formatter={(value: number) => [value.toFixed(2), 'Z-Score']}
          />
          {/* Danger zone background - handled via visual cues */}
          <Area
            type="monotone"
            dataKey="score"
            name="Z-Score"
            stroke="#34d399"
            strokeWidth={3}
            fill="#34d399"
            fillOpacity={0.15}
            dot={{ fill: '#34d399', r: 5, strokeWidth: 2, stroke: '#1e293b' }}
          />
        </AreaChart>
      </ResponsiveContainer>
      {/* Legend for zones */}
      <div className="flex justify-center gap-6 mt-2 text-xs">
        <div className="flex items-center gap-1">
          <div className="w-3 h-3 rounded-sm" style={{ background: 'var(--c-red)' }} />
          <span className="text-[var(--text-sub)]">خطر (&lt;1.81)</span>
        </div>
        <div className="flex items-center gap-1">
          <div className="w-3 h-3 rounded-sm" style={{ background: 'var(--c-yellow)' }} />
          <span className="text-[var(--text-sub)]">خاکستری (1.81-2.99)</span>
        </div>
        <div className="flex items-center gap-1">
          <div className="w-3 h-3 rounded-sm" style={{ background: 'var(--c-green)' }} />
          <span className="text-[var(--text-sub)]">ایمن (&gt;2.99)</span>
        </div>
      </div>
    </div>
  );
}

function HealthRadar({
  company,
  industry,
}: {
  company: { profitability: number; liquidity: number; leverage: number; efficiency: number; growth: number };
  industry: { profitability: number; liquidity: number; leverage: number; efficiency: number; growth: number };
}) {
  const radarData = [
    { dimension: 'سودآوری', company: company.profitability, industry: industry.profitability },
    { dimension: 'نقدینگی', company: company.liquidity, industry: industry.liquidity },
    { dimension: 'اهرم', company: company.leverage, industry: industry.leverage },
    { dimension: 'کارایی', company: company.efficiency, industry: industry.efficiency },
    { dimension: 'رشد', company: company.growth, industry: industry.growth },
  ];

  return (
    <ResponsiveContainer width="100%" height={350}>
      <RadarChart data={radarData} cx="50%" cy="50%" outerRadius="70%">
        <PolarGrid stroke="#334155" />
        <PolarAngleAxis dataKey="dimension" tick={{ fill: '#94a3b8', fontSize: 12 }} />
        <PolarRadiusAxis
          angle={90}
          domain={[0, 100]}
          tick={{ fill: '#475569', fontSize: 10 }}
          axisLine={false}
        />
        <Radar
          name="صنعت"
          dataKey="industry"
          stroke="#94a3b8"
          fill="#94a3b8"
          fillOpacity={0.1}
          strokeWidth={2}
          strokeDasharray="5 5"
        />
        <Radar
          name="شرکت"
          dataKey="company"
          stroke="#38bdf8"
          fill="#38bdf8"
          fillOpacity={0.2}
          strokeWidth={2}
        />
        <Legend
          wrapperStyle={{ color: '#94a3b8', fontSize: 12, paddingTop: 10 }}
        />
      </RadarChart>
    </ResponsiveContainer>
  );
}

function ZScoreComponents({ data }: { data: AnnualData }) {
  const X1 = ((data.totalEquity - data.totalLiabilities + data.retainedEarnings) / data.totalAssets).toFixed(2);
  const X2 = (data.retainedEarnings / data.totalAssets).toFixed(2);
  const X3 = (data.operatingProfit / data.totalAssets).toFixed(2);
  const X4 = (data.totalEquity / data.totalLiabilities).toFixed(2);
  const X5 = (data.revenue / data.totalAssets).toFixed(2);

  const components = [
    { id: 'X1', label: 'سرمایه در گردش / کل دارایی', value: X1, weight: '0.012', color: 'var(--c-blue)' },
    { id: 'X2', label: 'سود انباشته / کل دارایی', value: X2, weight: '0.014', color: 'var(--c-green)' },
    { id: 'X3', label: 'سود عملیاتی / کل دارایی', value: X3, weight: '0.033', color: 'var(--c-yellow)' },
    { id: 'X4', label: 'ارزش بازار بدهی / کل بدهی', value: X4, weight: '0.006', color: 'var(--c-purple)' },
    { id: 'X5', label: 'درآمد / کل دارایی', value: X5, weight: '0.999', color: 'var(--c-orange)' },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
      {components.map((c, i) => (
        <div key={i} className="p-3 rounded-lg text-center" style={{ background: 'rgba(0,0,0,0.2)' }}>
          <div className="text-xs text-[var(--text-sub)] mb-1">{c.id} (w={c.weight})</div>
          <div className="text-2xl font-black" style={{ color: c.color }}>{c.value}</div>
          <div className="text-xs text-[var(--text-sub)] mt-1">{c.label}</div>
        </div>
      ))}
    </div>
  );
}