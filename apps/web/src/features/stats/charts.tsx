import type { StatsSummaryResponse } from '@yardslot/shared';
import { format, parseISO } from 'date-fns';
import { type CSSProperties, type ReactNode, useRef, useState } from 'react';
import { Icon } from '../../components/icons/Icon';
import type { IconName } from '../../components/icons/names';
import { cx } from '../../components/ui/cx';
import { pl } from '../../i18n/pl';
import { formatDateShort } from '../../lib/time';
import { formatNumber, labelStep, niceMax, occupancyHours, percent } from './stats-data';
import styles from './Stats.module.scss';

const t = pl.stats;

// ───────────────────────────── Podpowiedź (hover) ─────────────────────────────

interface TooltipState {
  content: ReactNode;
  x: number;
  y: number;
}

/**
 * Podpowiedź przy znaczniku (hover / dotyk). Pozycja liczona w obsłudze zdarzenia względem
 * kontenera wykresu; dane są też w tabeli pod wykresem – podpowiedź to wygoda, nie jedyne źródło.
 */
function tooltipAt(
  event: React.PointerEvent<HTMLElement>,
  frame: HTMLElement | null,
  content: ReactNode,
): TooltipState | null {
  if (!frame) return null;
  const box = frame.getBoundingClientRect();
  const mark = event.currentTarget.getBoundingClientRect();
  return { content, x: mark.left + mark.width / 2 - box.left, y: mark.top - box.top };
}

function ChartTooltip({ tip }: { tip: TooltipState | null }) {
  if (!tip) return null;
  return (
    <div className={styles.tooltip} role="tooltip" style={{ left: tip.x, top: tip.y }}>
      {tip.content}
    </div>
  );
}

/** Dane wykresu w tabeli (dostępność: czytniki ekranu, klawiatura, wydruk). */
export function ChartTable({
  caption,
  head,
  rows,
}: {
  caption: string;
  head: string[];
  rows: (string | number)[][];
}) {
  return (
    <details className={styles.tableView}>
      <summary>{t.showTable}</summary>
      {/* Przewijany obszar musi być osiągalny klawiaturą (axe: scrollable-region-focusable). */}
      <div className={styles.tableScroll} role="region" aria-label={caption} tabIndex={0}>
        <table>
          <caption className="visually-hidden">{caption}</caption>
          <thead>
            <tr>
              {head.map((h) => (
                <th key={h} scope="col">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={String(row[0])}>
                {row.map((cell, i) =>
                  i === 0 ? (
                    <th key={i} scope="row">
                      {cell}
                    </th>
                  ) : (
                    <td key={i}>{typeof cell === 'number' ? formatNumber(cell) : cell}</td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

// ───────────────────────────── Kafelek liczby ─────────────────────────────

export function StatTile({ label, value, icon }: { label: string; value: string; icon: IconName }) {
  return (
    <div className={styles.tile}>
      <span className={styles.tileLabel}>
        <Icon name={icon} size={18} />
        {label}
      </span>
      <span className={styles.tileValue}>{value}</span>
    </div>
  );
}

// ───────────────────────────── Awizacje dziennie (słupki skumulowane) ─────────────────────────────

function Legend({ items }: { items: { label: string; className: string; total: number }[] }) {
  return (
    <ul className={styles.legend}>
      {items.map((item) => (
        <li key={item.label}>
          <span className={cx(styles.swatch, item.className)} aria-hidden="true" />
          {item.label}
          <span className={styles.legendValue}>{formatNumber(item.total)}</span>
        </li>
      ))}
    </ul>
  );
}

export function DailyTypeChart({ daily }: { daily: StatsSummaryResponse['daily'] }) {
  const frame = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<TooltipState | null>(null);
  const max = niceMax(Math.max(0, ...daily.map((d) => d.delivery + d.pickup)));
  const step = labelStep(daily.length);
  const totals = daily.reduce(
    (acc, d) => ({ delivery: acc.delivery + d.delivery, pickup: acc.pickup + d.pickup }),
    { delivery: 0, pickup: 0 },
  );

  return (
    <>
      <Legend
        items={[
          {
            label: pl.appointmentType.DELIVERY,
            className: styles.series1!,
            total: totals.delivery,
          },
          { label: pl.appointmentType.PICKUP, className: styles.series2!, total: totals.pickup },
        ]}
      />
      <div ref={frame} className={styles.plot}>
        <div className={styles.yAxis} aria-hidden="true">
          {[max, max / 2, 0].map((v) => (
            <span key={v}>{formatNumber(v)}</span>
          ))}
        </div>
        <div className={styles.barsArea}>
          <div className={styles.grid} aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <div className={styles.columns} aria-hidden="true">
            {daily.map((d) => {
              const total = d.delivery + d.pickup;
              return (
                <div
                  key={d.date}
                  className={styles.column}
                  onPointerEnter={(e) =>
                    setTip(
                      tooltipAt(
                        e,
                        frame.current,
                        <>
                          <strong>{formatDateShort(d.date)}</strong>
                          <span>
                            {pl.appointmentType.DELIVERY}: {d.delivery}
                          </span>
                          <span>
                            {pl.appointmentType.PICKUP}: {d.pickup}
                          </span>
                          <span>
                            {t.total}: {total}
                          </span>
                        </>,
                      ),
                    )
                  }
                  onPointerLeave={() => setTip(null)}
                >
                  {d.pickup > 0 && (
                    <span
                      className={cx(styles.segment, styles.series2)}
                      style={{ height: `${(d.pickup / max) * 100}%` }}
                    />
                  )}
                  {d.delivery > 0 && (
                    <span
                      className={cx(styles.segment, styles.series1)}
                      style={{ height: `${(d.delivery / max) * 100}%` }}
                    />
                  )}
                </div>
              );
            })}
          </div>
          <div className={styles.xAxis} aria-hidden="true">
            {daily.map((d, i) => (
              <span key={d.date}>{i % step === 0 ? format(parseISO(d.date), 'd.MM') : ''}</span>
            ))}
          </div>
        </div>
        <ChartTooltip tip={tip} />
      </div>
      <ChartTable
        caption={t.dailyTitle}
        head={[t.day, pl.appointmentType.DELIVERY, pl.appointmentType.PICKUP, t.total]}
        rows={daily.map((d) => [
          formatDateShort(d.date),
          d.delivery,
          d.pickup,
          d.delivery + d.pickup,
        ])}
      />
    </>
  );
}

// ───────────────────────────── Mapa obłożenia ─────────────────────────────

export function OccupancyHeatmap({ cells }: { cells: StatsSummaryResponse['occupancy'] }) {
  const frame = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<TooltipState | null>(null);
  const hours = occupancyHours(cells);
  const max = Math.max(1, ...cells.map((c) => c.count));
  const value = (weekday: number, hour: number) =>
    cells.find((c) => c.weekday === weekday && c.hour === hour)?.count ?? 0;
  const days = pl.availability.weekdaysShort;

  return (
    <>
      <div ref={frame} className={styles.heatmapWrap}>
        <div
          className={styles.heatmap}
          style={{ gridTemplateColumns: `auto repeat(${hours.length}, minmax(0, 1fr))` }}
          aria-hidden="true"
        >
          <span />
          {hours.map((h) => (
            <span key={h} className={styles.hourLabel}>
              {h % 2 === 0 ? h : ''}
            </span>
          ))}
          {days.map((day, index) => {
            const weekday = index + 1;
            return [
              <span key={`d${weekday}`} className={styles.dayLabel}>
                {day}
              </span>,
              ...hours.map((hour) => {
                const n = value(weekday, hour);
                return (
                  <span
                    key={`${weekday}-${hour}`}
                    className={cx(styles.cell, n === 0 && styles.cellEmpty)}
                    style={
                      n > 0
                        ? ({ '--level': `${Math.round(15 + (85 * n) / max)}%` } as CSSProperties)
                        : undefined
                    }
                    onPointerEnter={(e) =>
                      setTip(tooltipAt(e, frame.current, t.occupancyCell(day, hour, n)))
                    }
                    onPointerLeave={() => setTip(null)}
                  />
                );
              }),
            ];
          })}
        </div>
        <ChartTooltip tip={tip} />
      </div>
      <div className={styles.scaleLegend} aria-hidden="true">
        <span>{t.occupancyLow}</span>
        <span className={styles.scaleBar} />
        <span>{t.occupancyHigh}</span>
      </div>
      <ChartTable
        caption={t.occupancyTitle}
        head={[t.day, t.hour, t.count]}
        rows={cells.map((c) => [
          `${days[c.weekday - 1]} ${String(c.hour).padStart(2, '0')}:00`,
          `${String(c.hour).padStart(2, '0')}:00–${String(c.hour + 1).padStart(2, '0')}:00`,
          c.count,
        ])}
      />
    </>
  );
}

// ───────────────────────────── Punktualność ─────────────────────────────

const PUNCTUALITY: {
  key: keyof StatsSummaryResponse['punctuality'];
  icon: IconName;
  className: string;
}[] = [
  { key: 'onTime', icon: 'checkCircle', className: 'good' },
  { key: 'late', icon: 'clock', className: 'warning' },
  { key: 'noShow', icon: 'clockX', className: 'critical' },
];

export function PunctualityChart({ data }: { data: StatsSummaryResponse['punctuality'] }) {
  const total = data.onTime + data.late + data.noShow;
  return (
    <>
      <div className={styles.segmented} aria-hidden="true">
        {PUNCTUALITY.map(({ key, className }) =>
          data[key] > 0 ? (
            <span
              key={key}
              className={cx(styles.segmentH, styles[className])}
              style={{ flexGrow: data[key] }}
            />
          ) : null,
        )}
      </div>
      <ul className={styles.statusList}>
        {PUNCTUALITY.map(({ key, icon, className }) => (
          <li key={key}>
            <Icon name={icon} size={20} className={styles[`${className}Icon`]} />
            <span>{t.punctuality[key]}</span>
            <span className={styles.statusValue}>
              {formatNumber(data[key])}{' '}
              <span className={styles.muted}>({percent(data[key], total)}%)</span>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

// ───────────────────────────── Słupki poziome (jedna seria) ─────────────────────────────

export function HorizontalBars({
  rows,
  caption,
  labelHead,
}: {
  rows: { key: string; label: string; value: number; detail?: string }[];
  caption: string;
  labelHead: string;
}) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <>
      <ul className={styles.hbars}>
        {rows.map((r) => (
          <li key={r.key}>
            <span className={styles.hbarLabel}>{r.label}</span>
            <span className={styles.hbarTrack} aria-hidden="true">
              {r.value > 0 && (
                <span
                  className={cx(styles.hbar, styles.series1)}
                  style={{ width: `${(r.value / max) * 100}%` }}
                />
              )}
            </span>
            <span className={styles.hbarValue}>
              {formatNumber(r.value)}
              {r.detail && <span className={styles.muted}> · {r.detail}</span>}
            </span>
          </li>
        ))}
      </ul>
      <ChartTable
        caption={caption}
        head={[labelHead, t.count]}
        rows={rows.map((r) => [r.label, r.detail ? `${r.value} (${r.detail})` : r.value])}
      />
    </>
  );
}
