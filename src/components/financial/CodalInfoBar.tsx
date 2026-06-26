'use client';

interface CodalReportMeta {
  title: string;
  code: string;
  date: string;
  url: string;
  excelUrl: string;
  isAudited: boolean;
}

interface CodalMeta {
  source: string;
  totalReportsFound: number;
  latestReportTitle: string;
  reports: CodalReportMeta[];
  error?: string;
}

interface Props {
  meta?: CodalMeta;
}

export default function CodalInfoBar({ meta }: Props) {
  if (!meta) return null;

  const reportCount = meta.totalReportsFound || 0;

  return (
    <div className="mb-4 p-3 rounded-lg border text-sm" style={{
      background: meta.error ? 'rgba(251,191,36,0.05)' : 'rgba(56,189,248,0.05)',
      borderColor: meta.error ? 'rgba(251,191,36,0.2)' : 'rgba(56,189,248,0.2)',
    }}>
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2">
          {meta.error ? (
            <svg className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--c-yellow)' }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
            </svg>
          ) : (
            <svg className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--c-blue)' }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          )}
          <span style={{ 
            color: meta.error ? 'var(--c-yellow)' : 'var(--c-blue)', 
            fontWeight: 700, 
            fontSize: '12px' 
          }}>
            {meta.error ? 'داده‌های ناقص — منابع مالی' : 'داده‌های واقعی — منابع مالی'}
          </span>
          {reportCount > 0 && (
            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold" style={{ background: 'rgba(56,189,248,0.15)', color: 'var(--c-blue)' }}>
              {reportCount} گزارش کدال
            </span>
          )}
        </div>

        {meta.latestReportTitle && (
          <div className="text-xs text-[var(--text-sub)] max-w-sm truncate">
            {meta.latestReportTitle}
          </div>
        )}
      </div>

      {meta.error && (
        <div className="mt-2 pt-2 border-t text-xs flex items-center gap-1.5" style={{ borderColor: 'rgba(251,191,36,0.2)', color: 'var(--c-yellow)' }}>
          <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z" />
          </svg>
          {meta.error}
        </div>
      )}

      {/* Recent Reports List */}
      {meta.reports.length > 0 && (
        <div className="mt-2 pt-2 border-t border-[var(--border-fin)] max-h-28 overflow-y-auto">
          {meta.reports.slice(0, 5).map((report, i) => (
            <div key={i} className="flex items-center justify-between py-1 text-xs gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {report.isAudited ? (
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold flex-shrink-0" style={{ background: 'rgba(52,211,153,0.15)', color: 'var(--c-green)' }}>
                    حسابرسی شده
                  </span>
                ) : (
                  <span className="px-1.5 py-0.5 rounded text-[10px] flex-shrink-0" style={{ background: 'rgba(251,191,36,0.1)', color: 'var(--c-yellow)' }}>
                    حسابرسی نشده
                  </span>
                )}
                <span className="text-white truncate">{report.title}</span>
              </div>
              <span className="text-[var(--text-sub)] whitespace-nowrap flex-shrink-0">{report.date}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}