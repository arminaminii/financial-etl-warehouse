'use client';

import { AnnualData, YearlyData, ProductSegment } from '@/lib/financial-types';

interface Props {
  data: AnnualData;
  periods: YearlyData[];
  products?: ProductSegment[];
}

export default function RevenueSankey({ data, products }: Props) {
  const grossProfit = data.revenue - data.costOfGoodsSold;
  const totalCosts = data.operatingExpenses + data.financialExpenses;

  const prods = products || [
    { name: 'محصول اصلی', revenue: data.revenue * 0.6, color: '#38bdf8' },
    { name: 'محصول فرعی', revenue: data.revenue * 0.25, color: '#818cf8' },
    { name: 'سایر', revenue: data.revenue * 0.15, color: '#0ea5e9' },
  ];

  const nodes = [
    ...prods.map((p) => ({
      id: p.name,
      label: `${p.name} (${(p.revenue / 1000).toFixed(1)})`,
      color: p.color,
    })),
    { id: 'revenue', label: `درآمد (${(data.revenue / 1000).toFixed(1)})`, color: '#f8fafc' },
    { id: 'cogs', label: `بهای تمام (${(data.costOfGoodsSold / 1000).toFixed(1)})`, color: '#f87171' },
    { id: 'gross', label: `سود ناخالص (${(grossProfit / 1000).toFixed(1)})`, color: '#34d399' },
    { id: 'net', label: `سود خالص (${(data.netProfit / 1000).toFixed(1)})`, color: '#00e676' },
    { id: 'costs', label: `هزینه‌ها (${(totalCosts / 1000).toFixed(1)})`, color: '#fbbf24' },
  ];

  const links = [
    ...prods.map((p) => ({
      source: p.name,
      target: 'revenue',
      value: p.revenue,
    })),
    { source: 'revenue', target: 'cogs', value: data.costOfGoodsSold },
    { source: 'revenue', target: 'gross', value: grossProfit },
    { source: 'gross', target: 'costs', value: totalCosts },
    { source: 'gross', target: 'net', value: data.netProfit },
  ];

  return (
    <div className="fade-in">
      <div className="fin-card" style={{ minHeight: 500 }}>
        <div className="fin-card-header">
          <h5 className="fin-card-title">دیاگرام جریان درآمدی (Sankey)</h5>
          <span className="text-xs text-[var(--text-sub)] border border-[var(--border-fin)] px-2 py-0.5 rounded">
            جریان پول از فروش تا سود خالص
          </span>
        </div>
        <div className="fin-card-body p-0">
          <SankeySVG nodes={nodes} links={links} />
        </div>
      </div>
    </div>
  );
}

// Custom SVG Sankey implementation
function SankeySVG({
  nodes,
  links,
}: {
  nodes: { id: string; label: string; color: string }[];
  links: { source: string; target: string; value: number }[];
}) {
  const WIDTH = 900;
  const HEIGHT = 500;
  const NODE_X = [60, WIDTH / 2 - 40, WIDTH / 2 + 40, WIDTH - 140];
  const NODE_WIDTH = 18;
  const NODE_PADDING = 12;

  // Create column assignments
  const columns: Record<string, number> = {};
  const prods = nodes.filter((n) => !['revenue', 'cogs', 'gross', 'net', 'costs'].includes(n.id));
  prods.forEach((n) => (columns[n.id] = 0));
  columns['revenue'] = 1;
  columns['cogs'] = 2;
  columns['gross'] = 2;
  columns['costs'] = 3;
  columns['net'] = 3;

  // Calculate node values (total flow through)
  const nodeValues: Record<string, number> = {};
  for (const link of links) {
    nodeValues[link.source] = (nodeValues[link.source] || 0) + link.value;
    nodeValues[link.target] = (nodeValues[link.target] || 0) + link.value;
  }

  const maxValue = Math.max(...Object.values(nodeValues));
  const availableHeight = HEIGHT - 80;

  // Calculate node positions
  const nodePositions: Record<string, { x: number; y: number; h: number; w: number; color: string }> = {};

  // Group nodes by column
  const colGroups: Record<number, string[]> = {};
  for (const n of nodes) {
    const col = columns[n.id];
    if (!colGroups[col]) colGroups[col] = [];
    colGroups[col].push(n.id);
  }

  for (const [col, ids] of Object.entries(colGroups)) {
    const totalVal = ids.reduce((s, id) => s + (nodeValues[id] || 0), 0);
    let yOffset = (HEIGHT - (totalVal / maxValue) * availableHeight) / 2;
    for (const id of ids) {
      const val = nodeValues[id] || 0;
      const h = Math.max((val / maxValue) * availableHeight, 8);
      nodePositions[id] = {
        x: NODE_X[Number(col)],
        y: yOffset,
        h,
        w: NODE_WIDTH,
        color: nodes.find((n) => n.id === id)?.color || '#666',
      };
      yOffset += h + NODE_PADDING;
    }
  }

  // Calculate link positions (sourcePort, targetPort within nodes)
  interface LinkDef {
    source: string;
    target: string;
    value: number;
    sourceY: number;
    targetY: number;
    sourceH: number;
    targetH: number;
  }

  const linkDefs: LinkDef[] = [];
  const nodePortOffsets: Record<string, number> = {};

  for (const link of links) {
    const sn = nodePositions[link.source];
    const tn = nodePositions[link.target];
    if (!sn || !tn) continue;

    const sourceH = Math.max((link.value / maxValue) * availableHeight, 4);
    const targetH = Math.max((link.value / maxValue) * availableHeight, 4);

    const sy = (nodePortOffsets[link.source] || 0) + sn.y;
    const ty = (nodePortOffsets[link.target] || 0) + tn.y;

    nodePortOffsets[link.source] = (nodePortOffsets[link.source] || 0) + sourceH;
    nodePortOffsets[link.target] = (nodePortOffsets[link.target] || 0) + targetH;

    linkDefs.push({
      source: link.source,
      target: link.target,
      value: link.value,
      sourceY: sy,
      targetY: ty,
      sourceH,
      targetH,
    });
  }

  // Generate SVG paths for links
  function sankeyPath(link: LinkDef) {
    const sn = nodePositions[link.source];
    const tn = nodePositions[link.target];
    const x0 = sn.x + sn.w;
    const x1 = tn.x;
    const y0 = link.sourceY + link.sourceH / 2;
    const y1 = link.targetY + link.targetH / 2;
    const xi = (x0 + x1) / 2;
    return `M ${x0} ${y0} C ${xi} ${y0}, ${xi} ${y1}, ${x1} ${y1}`;
  }

  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="w-full" style={{ minHeight: 400 }}>
      {/* Links */}
      {linkDefs.map((link, i) => (
        <g key={i}>
          <path
            d={sankeyPath(link)}
            fill="none"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth={Math.max(link.sourceH * 0.9, 3)}
            shapeRendering="geometricPrecision"
          />
          <path
            d={sankeyPath(link)}
            fill="none"
            stroke="rgba(255,255,255,0.05)"
            strokeWidth={Math.max(link.sourceH * 1.2, 5)}
          />
        </g>
      ))}

      {/* Nodes */}
      {nodes.map((node) => {
        const pos = nodePositions[node.id];
        if (!pos) return null;
        return (
          <g key={node.id}>
            <rect
              x={pos.x}
              y={pos.y}
              width={pos.w}
              height={pos.h}
              fill={pos.color}
              rx={3}
              opacity={0.9}
            />
            {/* Label */}
            <text
              x={pos.x + pos.w + 6}
              y={pos.y + pos.h / 2}
              fill="#f8fafc"
              fontSize={11}
              fontWeight={600}
              dominantBaseline="middle"
              fontFamily="Vazirmatn"
            >
              {node.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}