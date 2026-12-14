import { CategoryScale, Chart, Filler, LinearScale, LineElement, PointElement, Tooltip, BarElement } from 'chart.js';
import { Bar, Line } from 'react-chartjs-2';
import { aqiColor, catOf } from '../lib/format';

Chart.register(CategoryScale, LinearScale, PointElement, LineElement, BarElement, Tooltip, Filler);
Chart.defaults.font.family = '"Inter Variable", Inter, ui-sans-serif, system-ui, sans-serif';
Chart.defaults.color = '#64748b';

const tooltip = { backgroundColor: '#0f1f2a', padding: 10, cornerRadius: 10, titleFont: { weight: '600' }, displayColors: false };
const grid = { color: 'rgba(148,163,184,0.18)', drawTicks: false };

/** AQI over time; missing hours are left as gaps, never drawn as zero. */
export function AqiLine({ points, label = 'AQI', height = 240, ariaLabel }) {
  const data = {
    labels: points.map((p) => new Date(p.time).toLocaleString(undefined, { weekday: 'short', hour: 'numeric' })),
    datasets: [{
      label, data: points.map((p) => p.value), spanGaps: false, borderWidth: 2.5, pointRadius: 0, pointHoverRadius: 5, tension: 0.35, fill: true,
      borderColor: '#17a384',
      backgroundColor: (ctx) => {
        const { chart } = ctx; const a = chart.chartArea;
        if (!a) return 'rgba(23,163,132,0.08)';
        const g = chart.ctx.createLinearGradient(0, a.top, 0, a.bottom);
        g.addColorStop(0, 'rgba(23,163,132,0.22)'); g.addColorStop(1, 'rgba(23,163,132,0)');
        return g;
      },
      segment: { borderColor: (ctx) => aqiColor(catOf(ctx.p1.parsed.y)) },
    }],
  };
  return (
    <div style={{ height }}>
      <Line aria-label={ariaLabel || `${label} chart, ${points.filter((p) => p.value !== null).length} values from ${points.length ? new Date(points[0].time).toLocaleString() : 'no data'}`} role="img" data={data} options={{
        maintainAspectRatio: false, interaction: { intersect: false, mode: 'index' },
        scales: { x: { grid: { display: false }, border: { display: false }, ticks: { maxTicksLimit: 6, padding: 8, maxRotation: 0, autoSkipPadding: 12 } }, y: { beginAtZero: true, suggestedMax: 160, grid, border: { display: false }, ticks: { padding: 8, maxTicksLimit: 5 } } },
        plugins: { tooltip: { ...tooltip, callbacks: { label: (c) => (c.parsed.y === null ? 'No data' : `${label} ${c.parsed.y} · ${catOf(c.parsed.y)}`) } } },
      }} />
    </div>
  );
}

export function Bars({ labels, values, height = 200 }) {
  return (
    <div style={{ height }}>
      <Bar data={{ labels, datasets: [{ data: values, backgroundColor: '#3fbf9f', hoverBackgroundColor: '#17a384', borderRadius: 6, maxBarThickness: 36 }] }}
        options={{ maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip }, scales: { x: { grid: { display: false }, border: { display: false } }, y: { beginAtZero: true, grid, border: { display: false }, ticks: { precision: 0 } } } }} />
    </div>
  );
}
