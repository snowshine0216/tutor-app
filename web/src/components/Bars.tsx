import { barPct, type DaySum } from '../costs/view';

// Daily spend bars (CNY). Plain HTML so it works on iPad Safari without a chart library.
export const Bars = ({ days }: { days: DaySum[] }) => {
  const max = Math.max(0, ...days.map((d) => d.cny));
  return (
    <div className="bars" role="img" aria-label={`每日费用，最高 ¥${max.toFixed(2)}`}>
      {days.map((d) => (
        <div key={d.key} className="barcol" title={`${d.key}：¥${d.cny.toFixed(4)}，${d.calls} 次`}>
          <div className="cbar" style={{ height: `${barPct(d.cny, max)}%` }} />
          <div className="barlab">{d.key.slice(5)}</div>
        </div>
      ))}
    </div>
  );
};
