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
  ReferenceLine,
} from 'recharts';

interface Props {
  data: AnnualData;
  periods: YearlyData[];
}

export default function CostStructure({ data }: Props) {
  const totalCost = data.costBreakdown.materials + data.costBreakdown.overhead + data.costBreakdown.labor;
  const breakevenPoint = data.fixedCosts / (1 - data.variableCostRatio);

  return (
    <div className="fade-in grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* Breakeven */}
      <div className="fin-card">
        <div className="fin-card-header">
          <h5 className="fin-card-title">نقطه سر به سر</h5>
        </div>
        <div className="fin-card-body">
          <BreakevenChart
            fixedCosts={data.fixedCosts}
            variableRatio={data.variableCostRatio}
            maxRevenue={data.revenue}
          />
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="text-center p-3 rounded-lg" style={{ background: 'rgba(0,0,0,0.2)' }}>
              <div className="text-xs text-[var(--text-sub)]">نقطه سر به سر</div>
              <div className="text-lg font-black" style={{ color: 'var(--c-blue)' }}>
                {Math.round(breakevenPoint).toLocaleString('fa-IR')}
              </div>
              <div className="text-xs text-[var(--text-sub)]">میلیارد ریال</div>
            </div>
            <div className="text-center p-3 rounded-lg" style={{ background: 'rgba(0,0,0,0.2)' }}>
              <div className="text-xs text-[var(--text-sub)]">حاشیه ایمنی</div>
              <div className="text-lg font-black" style={{ color: 'var(--c-green)' }}>
                {(((data.revenue - breakevenPoint) / data.revenue) * 100).toFixed(1)}%
              </div>
              <div className="text-xs text-[var(--text-sub)]">فاصله تا سر به سر</div>
            </div>
          </div>
        </div>
      </div>

      {/* Sunburst / Cost Breakdown */}
      <div className="fin-card">
        <div className="fin-card-header">
          <h5 className="fin-card-title">ساختار دقیق هزینه</h5>
        </div>
        <div className="fin-card-body">
          <CostSunburst data={data} totalCost={totalCost} />
        </div>
      </div>
    </div>
  );
}

function BreakevenChart({
  fixedCosts,
  variableRatio,
  maxRevenue,
}: {
  fixedCosts: number;
  variableRatio: number;
  maxRevenue: number;
}) {
  const points = [];
  for (let i = 0; i <= 100; i += 5) {
    const revenue = (i / 100) * maxRevenue;
    const totalCost = fixedCosts + revenue * variableRatio;
    points.push({
      utilization: i + '%',
      revenue: Math.round(revenue / 100) / 10,
      cost: Math.round(totalCost / 100) / 10,
    });
  }

  const breakevenPct = (fixedCosts / (maxRevenue * (1 - variableRatio))) * 100;

  return (
    <ResponsiveContainer width="100%" height={300}>
      <LineChart data={points} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="4 4" stroke="#334155" />
        <XAxis
          dataKey="utilization"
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
        />
        <ReferenceLine
          x={Math.round(breakevenPct) + '%'}
          stroke="#fbbf24"
          strokeDasharray="5 5"
          label={{ value: 'سر به سر', fill: '#fbbf24', fontSize: 11, position: 'top' }}
        />
        <Line type="linear" dataKey="revenue" name="درآمد" stroke="#34d399" strokeWidth={3} dot={false} />
        <Line type="linear" dataKey="cost" name="هزینه کل" stroke="#f87171" strokeWidth={3} dot={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

function CostSunburst({ data, totalCost }: { data: AnnualData; totalCost: number }) {
  const matPct = ((data.costBreakdown.materials / totalCost) * 100).toFixed(1);
  const ohPct = ((data.costBreakdown.overhead / totalCost) * 100).toFixed(1);
  const labPct = ((data.costBreakdown.labor / totalCost) * 100).toFixed(1);

  // Build nested cost structure
  const mainCategories = [
    { name: 'مواد اولیه', value: data.costBreakdown.materials, pct: matPct, color: '#38bdf8', children: data.costBreakdown.materialDetails },
    { name: 'سربار تولید', value: data.costBreakdown.overhead, pct: ohPct, color: '#a78bfa', children: [] },
    { name: 'دستمزد', value: data.costBreakdown.labor, pct: labPct, color: '#34d399', children: [] },
  ];

  return (
    <div className="space-y-4">
      {/* Visual concentric bars */}
      <div className="space-y-3">
        {mainCategories.map((cat, i) => (
          <div key={i}>
            <div className="flex justify-between text-sm mb-1">
              <span style={{ color: cat.color }}>{cat.name}</span>
              <span className="text-[var(--text-sub)]">
                {cat.value.toLocaleString('fa-IR')} ({cat.pct}%)
              </span>
            </div>
            <div className="w-full h-5 rounded-full" style={{ background: 'rgba(0,0,0,0.3)' }}>
              <div
                className="h-full rounded-full transition-all duration-700"
                style={{
                  width: `${(cat.value / totalCost) * 100}%`,
                  background: `linear-gradient(90deg, ${cat.color}, ${cat.color}88)`,
                }}
              />
            </div>
            {/* Sub-items */}
            {cat.children.length > 0 && (
              <div className="mr-4 mt-2 space-y-1.5">
                {cat.children.map((child, j) => (
                  <div key={j}>
                    <div className="flex justify-between text-xs text-[var(--text-sub)]">
                      <span>{child.name}</span>
                      <span>{child.value.toLocaleString('fa-IR')}</span>
                    </div>
                    <div className="w-full h-2 rounded-full" style={{ background: 'rgba(0,0,0,0.2)' }}>
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${(child.value / cat.value) * 100}%`,
                          background: `${cat.color}66`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Total */}
      <div className="mt-4 pt-3 border-t border-[var(--border-fin)] flex justify-between items-center">
        <span className="font-bold text-white">بهای تمام شده کل</span>
        <span className="text-lg font-black" style={{ color: 'var(--c-red)' }}>
          {totalCost.toLocaleString('fa-IR')}
          <small className="text-xs font-normal mr-1">میلیارد ریال</small>
        </span>
      </div>
    </div>
  );
}