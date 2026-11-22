import { AppointmentStatus, OccupancyLevel } from '@yardslot/shared';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { pl } from '../../i18n/pl';
import { OccupancyBadge, StatusBadge } from './Badge';
import { Button, IconButton } from './Button';
import { SegmentedControl } from './Choice';
import { type Column, DataTable, Pagination } from './DataTable';
import { Modal } from './Dialog';
import { Field, Input } from './Field';
import { useToast } from './toast-context';
import { ToastProvider } from './ToastProvider';

describe('Button', () => {
  it('w trakcie ładowania ustawia aria-busy i blokuje kliknięcie, zachowując fokus', async () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Zapisz
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Zapisz' });
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).not.toBeDisabled();
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('przycisk-ikona ma nazwę dostępną z etykiety', () => {
    render(<IconButton icon="close" label="Zamknij okno" />);
    expect(screen.getByRole('button', { name: 'Zamknij okno' })).toBeInTheDocument();
  });
});

describe('Field', () => {
  it('wiąże podpowiedź i błąd z kontrolką (aria-describedby, aria-invalid)', () => {
    render(
      <Field label="VIN" hint="17 znaków" error="VIN musi mieć dokładnie 17 znaków." required>
        <Input />
      </Field>,
    );
    const input = screen.getByLabelText(/VIN/);
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toBeRequired();
    expect(input).toHaveAccessibleDescription('17 znaków VIN musi mieć dokładnie 17 znaków.');
  });

  it('ostrzeżenie nie oznacza pola jako błędnego', () => {
    render(
      <Field label="VIN" warning="Cyfra kontrolna nie zgadza się">
        <Input />
      </Field>,
    );
    const input = screen.getByLabelText('VIN');
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(input).toHaveAccessibleDescription('Cyfra kontrolna nie zgadza się');
  });
});

describe('Etykiety statusów (nie tylko kolor)', () => {
  it.each(Object.values(AppointmentStatus))('status %s ma etykietę tekstową i ikonę', (status) => {
    const { container } = render(<StatusBadge status={status} />);
    expect(screen.getByText(pl.appointmentStatus[status])).toBeInTheDocument();
    expect(container.querySelector('svg[data-icon]')).not.toBeNull();
  });

  it.each(Object.values(OccupancyLevel))('poziom %s ma etykietę tekstową i ikonę', (level) => {
    const { container } = render(<OccupancyBadge level={level} />);
    expect(screen.getByText(pl.occupancy[level])).toBeInTheDocument();
    expect(container.querySelector('svg[data-icon]')).not.toBeNull();
  });
});

describe('Modal', () => {
  function Harness({ onClose }: { onClose: () => void }) {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          Otwórz
        </button>
        <Modal
          open={open}
          onClose={() => {
            setOpen(false);
            onClose();
          }}
          title="Odrzucenie zgłoszenia"
          description="YS-2026-000124"
        >
          <p>Treść</p>
        </Modal>
      </>
    );
  }

  it('ma nazwę i opis, zamyka się przyciskiem i oddaje fokus', async () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    const opener = screen.getByRole('button', { name: 'Otwórz' });
    await userEvent.click(opener);

    const dialog = screen.getByRole('dialog', { name: 'Odrzucenie zgłoszenia' });
    expect(dialog).toHaveAccessibleDescription('YS-2026-000124');
    await userEvent.click(within(dialog).getByRole('button', { name: pl.ui.close }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Treść')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });
});

interface Row {
  id: string;
  ref: string;
  count: number;
}

describe('DataTable', () => {
  const rows: Row[] = [
    { id: '1', ref: 'YS-1', count: 3 },
    { id: '2', ref: 'YS-2', count: 1 },
  ];
  const columns: Column<Row, 'ref' | 'count'>[] = [
    { id: 'ref', header: 'Numer', render: (r) => r.ref, sortKey: 'ref', primary: true },
    { id: 'count', header: 'Auta', render: (r) => r.count, sortKey: 'count' },
    { id: 'plain', header: 'Bez sortowania', render: () => '–' },
  ];

  it('sortowanie: aria-sort i przełączanie kierunku', async () => {
    const onSortChange = vi.fn();
    const { rerender } = render(
      <DataTable
        caption="Awizacje"
        columns={columns}
        rows={rows}
        getRowKey={(r) => r.id}
        sort={{ key: 'ref', order: 'asc' }}
        onSortChange={onSortChange}
      />,
    );
    const headers = screen.getAllByRole('columnheader');
    expect(headers[0]).toHaveAttribute('aria-sort', 'ascending');
    expect(headers[1]).toHaveAttribute('aria-sort', 'none');
    expect(headers[2]).not.toHaveAttribute('aria-sort');

    await userEvent.click(within(headers[0]!).getByRole('button'));
    expect(onSortChange).toHaveBeenLastCalledWith({ key: 'ref', order: 'desc' });
    await userEvent.click(within(headers[1]!).getByRole('button'));
    expect(onSortChange).toHaveBeenLastCalledWith({ key: 'count', order: 'asc' });

    rerender(
      <DataTable
        caption="Awizacje"
        columns={columns}
        rows={rows}
        getRowKey={(r) => r.id}
        sort={{ key: 'count', order: 'desc' }}
        onSortChange={onSortChange}
      />,
    );
    expect(screen.getAllByRole('columnheader')[1]).toHaveAttribute('aria-sort', 'descending');
  });

  it('wiersz otwiera szczegóły także z klawiatury (przycisk w kolumnie głównej)', async () => {
    const onRowClick = vi.fn();
    render(
      <DataTable
        caption="Awizacje"
        columns={columns}
        rows={rows}
        getRowKey={(r) => r.id}
        onRowClick={onRowClick}
      />,
    );
    screen.getByRole('button', { name: 'YS-2' }).focus();
    await userEvent.keyboard('{Enter}');
    expect(onRowClick).toHaveBeenCalledWith(rows[1]);
    expect(onRowClick).toHaveBeenCalledTimes(1);
  });

  it('pokazuje stan pusty i stan ładowania', () => {
    const { rerender } = render(
      <DataTable
        caption="Awizacje"
        columns={columns}
        rows={[]}
        getRowKey={(r) => r.id}
        empty={<p>Pusto</p>}
      />,
    );
    expect(screen.getByText('Pusto')).toBeInTheDocument();
    rerender(
      <DataTable caption="Awizacje" columns={columns} rows={[]} getRowKey={(r) => r.id} loading />,
    );
    expect(screen.getByRole('table')).toHaveAttribute('aria-busy', 'true');
  });
});

describe('Pagination', () => {
  it('blokuje przyciski na krańcach i zmienia stronę', async () => {
    const onPageChange = vi.fn();
    render(<Pagination page={1} pageSize={10} total={25} onPageChange={onPageChange} />);
    expect(screen.getByText(pl.ui.pageOf(1, 3))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: pl.ui.previousPage })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: pl.ui.nextPage }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });
});

describe('SegmentedControl', () => {
  it('to grupa przycisków opcji – zmiana strzałkami', async () => {
    function Harness() {
      const [value, setValue] = useState<'day' | 'week' | 'month'>('week');
      return (
        <SegmentedControl
          legend="Widok"
          value={value}
          onChange={setValue}
          options={[
            { value: 'day', label: 'Dzień' },
            { value: 'week', label: 'Tydzień' },
            { value: 'month', label: 'Miesiąc' },
          ]}
        />
      );
    }
    render(<Harness />);
    expect(screen.getByRole('group', { name: 'Widok' })).toBeInTheDocument();
    const week = screen.getByRole('radio', { name: 'Tydzień' });
    expect(week).toBeChecked();
    week.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'Miesiąc' })).toBeChecked();
  });
});

describe('Toast', () => {
  function Trigger() {
    const toast = useToast();
    return (
      <button
        type="button"
        onClick={() => toast.show({ title: 'Zapisano', description: 'YS-1', duration: 1000 })}
      >
        Pokaż
      </button>
    );
  }

  it('pokazuje komunikat w regionie live i zamyka go po czasie', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>,
    );
    const region = screen.getByRole('region', { name: pl.ui.notifications });
    expect(region).toHaveAttribute('aria-live', 'polite');

    await userEvent.click(screen.getByRole('button', { name: 'Pokaż' }));
    expect(within(region).getByText('Zapisano')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(1100);
    });
    expect(within(region).queryByText('Zapisano')).not.toBeInTheDocument();
    vi.useRealTimers();
  });

  it('przy otwartym oknie modalnym komunikat trafia do okna (inaczej zasłania go top layer)', async () => {
    function InDialog() {
      const [open, setOpen] = useState(true);
      return (
        <Modal open={open} onClose={() => setOpen(false)} title="Szczegóły">
          <Trigger />
        </Modal>
      );
    }
    render(
      <ToastProvider>
        <InDialog />
      </ToastProvider>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Szczegóły' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Pokaż' }));
    const outlet = within(dialog).getByRole('region', { name: pl.ui.notifications });
    expect(within(outlet).getByText('Zapisano')).toBeInTheDocument();

    // Po zamknięciu okna komunikat wraca do regionu strony.
    await userEvent.click(within(dialog).getByRole('button', { name: pl.ui.close }));
    const page = screen.getByRole('region', { name: pl.ui.notifications });
    expect(within(page).getByText('Zapisano')).toBeInTheDocument();
  });
});
