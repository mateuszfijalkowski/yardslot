import type { ReactNode } from 'react';
import { pl } from '../../i18n/pl';
import { Icon } from '../icons/Icon';
import { IconButton } from './Button';
import { cx } from './cx';
import styles from './DataTable.module.scss';
import { Skeleton } from './Feedback';

export type SortOrder = 'asc' | 'desc';

export interface SortState<K extends string = string> {
  key: K;
  order: SortOrder;
}

export interface Column<T, K extends string = string> {
  /** Unikalny identyfikator kolumny. */
  id: string;
  header: string;
  render: (row: T) => ReactNode;
  /** Klucz sortowania (np. pole API); brak = kolumna niesortowalna. */
  sortKey?: K;
  align?: 'start' | 'end';
  /** Krój monospace (rejestracje, VIN, numery). */
  mono?: boolean;
  /** Na telefonie: kolumna jako nagłówek karty (bez etykiety). */
  primary?: boolean;
  hideOnMobile?: boolean;
}

export interface DataTableProps<T, K extends string = string> {
  /** Opis tabeli dla czytników ekranu. */
  caption: string;
  columns: readonly Column<T, K>[];
  rows: readonly T[];
  getRowKey: (row: T) => string;
  sort?: SortState<K>;
  onSortChange?: (sort: SortState<K>) => void;
  /** Wiersz otwiera szczegóły – kolumna `primary` staje się przyciskiem (dostęp z klawiatury). */
  onRowClick?: (row: T) => void;
  loading?: boolean;
  empty?: ReactNode;
  className?: string;
}

/**
 * Tabela z sortowaniem (`aria-sort`), stanem ładowania i pustym; na telefonie wiersze jako karty.
 * Sortowanie i paginacja są sterowane z zewnątrz (stan w URL / zapytaniu do API).
 */
export function DataTable<T, K extends string = string>({
  caption,
  columns,
  rows,
  getRowKey,
  sort,
  onSortChange,
  onRowClick,
  loading = false,
  empty,
  className,
}: DataTableProps<T, K>) {
  const toggleSort = (key: K) => {
    if (!onSortChange) return;
    const order: SortOrder = sort?.key === key && sort.order === 'asc' ? 'desc' : 'asc';
    onSortChange({ key, order });
  };

  if (!loading && rows.length === 0 && empty) return <>{empty}</>;

  return (
    <div className={cx(styles.wrap, className)}>
      <table className={styles.table} aria-busy={loading || undefined}>
        <caption className={styles.caption}>{caption}</caption>
        <thead>
          <tr>
            {columns.map((col) => {
              const active = col.sortKey !== undefined && sort?.key === col.sortKey;
              const ariaSort = active
                ? sort.order === 'asc'
                  ? 'ascending'
                  : 'descending'
                : undefined;
              return (
                <th
                  key={col.id}
                  scope="col"
                  className={cx(styles.th, col.align === 'end' && styles.end)}
                  aria-sort={col.sortKey ? (ariaSort ?? 'none') : undefined}
                >
                  {col.sortKey && onSortChange ? (
                    <button
                      type="button"
                      className={cx(styles.sortButton, active && styles.sorted)}
                      onClick={() => toggleSort(col.sortKey!)}
                    >
                      {col.header}
                      <Icon
                        name="chevronDown"
                        size={16}
                        className={cx(
                          !active && styles.sortIdle,
                          active && sort?.order === 'asc' && styles.flip,
                        )}
                      />
                      <span className="visually-hidden">
                        {active
                          ? sort.order === 'asc'
                            ? pl.ui.sortAscending
                            : pl.ui.sortDescending
                          : pl.ui.sortBy(col.header)}
                      </span>
                    </button>
                  ) : (
                    col.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {loading
            ? Array.from({ length: 5 }, (_, i) => (
                <tr key={`skeleton-${i}`} className={styles.row}>
                  {columns.map((col) => (
                    <td key={col.id} className={styles.td} data-label={col.header}>
                      <Skeleton width={col.primary ? '70%' : '50%'} />
                    </td>
                  ))}
                </tr>
              ))
            : rows.map((row) => (
                <tr
                  key={getRowKey(row)}
                  className={cx(styles.row, onRowClick && styles.clickable)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                >
                  {columns.map((col) => (
                    <td
                      key={col.id}
                      data-label={col.header}
                      className={cx(
                        styles.td,
                        col.align === 'end' && styles.end,
                        col.mono && styles.mono,
                        col.primary && styles.primaryCell,
                        col.hideOnMobile && styles.hideOnMobile,
                      )}
                    >
                      {col.primary && onRowClick ? (
                        <button
                          type="button"
                          className={styles.rowButton}
                          onClick={(event) => {
                            event.stopPropagation();
                            onRowClick(row);
                          }}
                        >
                          {col.render(row)}
                        </button>
                      ) : (
                        col.render(row)
                      )}
                    </td>
                  ))}
                </tr>
              ))}
        </tbody>
      </table>
    </div>
  );
}

export interface PaginationProps {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
}

export function Pagination({ page, pageSize, total, onPageChange }: PaginationProps) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <nav className={styles.pagination} aria-label={pl.ui.pagination}>
      <p className={styles.pageInfo}>{pl.ui.totalResults(total)}</p>
      <div className={styles.pageButtons}>
        <IconButton
          icon="chevronLeft"
          variant="secondary"
          size="sm"
          label={pl.ui.previousPage}
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
        />
        <span className={styles.pageInfo} aria-current="page">
          {pl.ui.pageOf(page, pages)}
        </span>
        <IconButton
          icon="chevronRight"
          variant="secondary"
          size="sm"
          label={pl.ui.nextPage}
          onClick={() => onPageChange(page + 1)}
          disabled={page >= pages}
        />
      </div>
    </nav>
  );
}
