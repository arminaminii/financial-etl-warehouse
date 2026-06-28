'use client';

import { AnnualData, YearlyData } from '@/lib/financial-types';

interface Props {
  data: AnnualData;
  periods: YearlyData[];
}

export default function DupontModel({ data }: Props) {
  const { dupontMargin, dupontTurnover, dupontLeverage, returnOnEquity } = data;
  const calculatedROE = (dupontMargin / 100) * dupontTurnover * dupontLeverage * 100;

  return (
    <div className="fade-in">
      <div className="fin-card" style={{ minHeight: 500 }}>
        <div className="fin-card-header">
          <h5 className="fin-card-title">مدل تحلیل دوپونت (تجزیه ROE)</h5>
        </div>
        <div className="fin-card-body flex flex-col items-center py-8">
          {/* ROE Root */}
          <div
            className="px-6 py-4 rounded-lg text-center"
            style={{
              background: 'rgba(56,189,248,0.1)',
              border: '1px solid var(--c-blue)',
              boxShadow: '0 0 20px rgba(56,189,248,0.2)',
            }}
          >
            <div className="text-xs text-[var(--text-sub)]">ROE</div>
            <div className="text-4xl font-black text-white">{returnOnEquity}%</div>
            <div className="text-xs text-[var(--text-sub)] mt-1">
              = {dupontMargin}% x {dupontTurnover} x {dupontLeverage}
            </div>
          </div>

          {/* Connector Line */}
          <div className="w-1/2 border-t-2 border-[var(--border-fin)] my-4 relative">
            <div className="absolute -top-px" style={{ left: '25%', width: 0, height: 20, borderLeft: '2px solid var(--border-fin)' }} />
            <div className="absolute -top-px" style={{ left: '50%', width: 0, height: 20, borderLeft: '2px solid var(--border-fin)' }} />
            <div className="absolute -top-px" style={{ left: '75%', width: 0, height: 20, borderLeft: '2px solid var(--border-fin)' }} />
          </div>

          {/* Three Components */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 w-full max-w-2xl">
            <DupontCard
              label="حاشیه سود خالص"
              value={dupontMargin}
              suffix="%"
              color="#fbbf24"
              description="سود خالص / درآمد"
              pctWidth={Math.min(dupontMargin, 50)}
            />
            <DupontCard
              label="گردش دارایی‌ها"
              value={dupontTurnover}
              suffix="x"
              color="#38bdf8"
              description="درآمد / کل دارایی"
              pctWidth={Math.min(dupontTurnover * 50, 100)}
            />
            <DupontCard
              label="اهرم مالی"
              value={dupontLeverage}
              suffix="x"
              color="#34d399"
              description="کل دارایی / حقوق صاحبان سهام"
              pctWidth={Math.min(dupontLeverage * 40, 100)}
            />
          </div>

          {/* Analysis Insight */}
          <div className="mt-8 p-4 rounded-lg border border-[var(--border-fin)] w-full max-w-2xl flex items-start gap-3" style={{ background: 'rgba(0,0,0,0.3)' }}>
            <svg className="w-6 h-6 flex-shrink-0 mt-0.5" style={{ color: 'var(--c-yellow)' }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 18v-5.25m0 0a6.01 6.01 0 001.5-.189m-1.5.189a6.01 6.01 0 01-1.5-.189m3.75 7.478a12.06 12.06 0 01-4.5 0m3.75 2.383a14.406 14.406 0 01-3 0M14.25 18v-.192c0-.983.658-1.823 1.508-2.316a7.5 7.5 0 10-7.517 0c.85.493 1.509 1.333 1.509 2.316V18" />
            </svg>
            <div>
              <div className="font-bold text-white text-sm">تحلیل ریشه‌ای</div>
              <div className="text-xs text-[var(--text-sub)] mt-1 leading-relaxed">
                کاهش ROE نسبت به سال قبل عمدتاً ناشی از افت{' '}
                <strong className="text-white">حاشیه سود خالص</strong>{' '}
                (به دلیل تورم مواد اولیه) است، در حالی که گردش دارایی ثابت مانده است.
                اهرم مالی نیز با کاهش بدهی‌ها بهبود یافته است.
              </div>
            </div>
          </div>

          {/* Formula Breakdown Table */}
          <div className="mt-6 w-full max-w-2xl">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-center">
              <FormulaStep step="1" label="درآمد" value={`${(data.revenue / 1000).toFixed(1)} T`} />
              <FormulaStep step="2" label="سود خالص" value={`${(data.netProfit / 1000).toFixed(1)} T`} />
              <FormulaStep step="3" label="کل دارایی" value={`${(data.totalAssets / 1000).toFixed(1)} T`} />
              <FormulaStep step="4" label="حقوق صاحبان" value={`${(data.totalEquity / 1000).toFixed(1)} T`} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function DupontCard({
  label,
  value,
  suffix,
  color,
  description,
  pctWidth,
}: {
  label: string;
  value: number;
  suffix: string;
  color: string;
  description: string;
  pctWidth: number;
}) {
  return (
    <div
      className="text-center p-4 rounded-lg border border-[var(--border-fin)]"
      style={{ background: 'rgba(0,0,0,0.3)' }}
    >
      <div className="text-xs text-[var(--text-sub)] mb-1">{label}</div>
      <div className="text-3xl font-black" style={{ color }}>
        {value}
        <span className="text-lg font-normal">{suffix}</span>
      </div>
      <div className="w-full h-1 rounded-full mt-3 mb-2" style={{ background: '#334155' }}>
        <div
          className="h-full rounded-full transition-all duration-700"
          style={{ width: `${pctWidth}%`, background: color }}
        />
      </div>
      <div className="text-xs text-[var(--text-sub)]">{description}</div>
    </div>
  );
}

function FormulaStep({
  step,
  label,
  value,
}: {
  step: string;
  label: string;
  value: string;
}) {
  return (
    <div className="p-3 rounded-lg" style={{ background: 'rgba(0,0,0,0.2)' }}>
      <div className="text-xs text-[var(--text-sub)]">مرحله {step}</div>
      <div className="text-sm font-bold text-white mt-1">{label}</div>
      <div className="text-xs mt-0.5" style={{ color: 'var(--c-blue)' }}>{value}</div>
    </div>
  );
}