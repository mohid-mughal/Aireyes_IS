import { CategoryScale, Chart, Filler, LinearScale, LineElement, PointElement, Tooltip, BarElement } from 'chart.js';
import { Bar, Line } from 'react-chartjs-2';
import { aqiColor, catOf } from '../lib/format';

Chart.register(CategoryScale, LinearScale, PointElement, LineElement, BarElement, Tooltip, Filler);

/** AQI over time; missing hours are left as gaps, never drawn as zero. */
export function AqiLine({ points, label = 'AQI', height = 220 }) {
  const data = {
    labels: points.map((p) => new Date(p.time).toLocaleString(undefined, { weekday: 'short', hour: '2-digit' })),
    datasets: [{ label, data: points.map((p) => p.value), spanGaps: false, borderColor: '#0e7c6b', backgroundColor: 'rgba(19,152,127,0.08)', fill: true, pointRadius: 0, tension: 0.25,
      segment: { borderColor: (ctx) => aqiColor(catOf(ctx.p1.parsed.y)) } }],
  };
  return (
    <div style={{ height }}>
      <Line data={data} options={{ maintainAspectRatio: false, interaction: { intersect: false, mode: 'index' }, scales: { x: { ticks: { maxTicksLimit: 8 } }, y: { beginAtZero: true, suggestedMax: 200 } }, plugins: { tooltip: { callbacks: { label: (c) => (c.parsed.y === null ? 'No data' : `${label} ${c.parsed.y} (${catOf(c.parsed.y)})`) } } } }} />
    </div>
  );
}

export function Bars({ labels, values, height = 200 }) {
  return (
    <div style={{ height }}>
      <Bar data={{ labels, datasets: [{ data: values, backgroundColor: '#13987f' }] }} options={{ maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }} />
    </div>
  );
}
