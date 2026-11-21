import { render, screen } from '@testing-library/react';
import { useForm } from 'react-hook-form';
import {
  type BookingFormValues,
  bookingResolver,
  EMPTY_VALUES,
  fieldForPath,
  stepOfField,
  toRequest,
} from './booking-form';
import { VinListField } from './VinListField';

const VALID: BookingFormValues = {
  ...EMPTY_VALUES,
  startAt: '2026-12-02T09:00:00.000Z',
  date: '2026-12-02',
  vehicleCount: 2,
  truckPlate: 'wx 1234a',
  documentNumber: 'WZ/1',
  contactName: 'Jan Testowy',
  contactEmail: 'Jan@Example.com',
  companyName: 'Fikcyjny Transport',
};

const resolve = (values: BookingFormValues) =>
  bookingResolver(values, undefined, { fields: {}, shouldUseNativeValidation: false });

describe('formularz rezerwacji – walidacja wspólnym schematem API', () => {
  it('poprawne dane przechodzą; żądanie ma VIN-y z tekstu (po jednym w linii)', async () => {
    expect((await resolve(VALID)).errors).toEqual({});
    expect(
      toRequest({ ...VALID, vinText: '1M8GDM9AXKP042788\n\n 1HGCM82633A004352 ' }).vins,
    ).toEqual(['1M8GDM9AXKP042788', '1HGCM82633A004352']);
  });

  it('brak terminu → komunikat „wybierz termin”', async () => {
    const { errors } = await resolve({ ...VALID, startAt: '' });
    expect(errors.startAt?.message).toBe('Najpierw wybierz termin w kalendarzu.');
  });

  it('PICKUP: liczba VIN-ów musi równać się liczbie aut – błąd przy polu VIN', async () => {
    const { errors } = await resolve({ ...VALID, type: 'PICKUP', vinText: '1M8GDM9AXKP042788' });
    expect(errors.vinText?.message).toBe(
      'Przy odbiorze podaj VIN każdego auta (liczba VIN-ów = liczba aut).',
    );
  });

  it('błąd konkretnego VIN-u (vins.1) trafia do pola tekstowego', async () => {
    const { errors } = await resolve({ ...VALID, vinText: '1M8GDM9AXKP042788\nZLY' });
    expect(errors.vinText?.message).toBe('VIN musi mieć dokładnie 17 znaków.');
  });

  it('ścieżki błędów z API → pola i kroki formularza', () => {
    expect(fieldForPath('vins.3')).toBe('vinText');
    expect(fieldForPath('truckPlate')).toBe('truckPlate');
    expect(fieldForPath('yardId')).toBeNull();
    expect(stepOfField('startAt')).toBe(0);
    expect(stepOfField('vinText')).toBe(2);
    expect(stepOfField('contactEmail')).toBe(3);
  });
});

function VinHarness({
  text,
  expected,
  required,
}: {
  text: string;
  expected: number;
  required: boolean;
}) {
  const { register } = useForm<{ vinText: string }>({ defaultValues: { vinText: text } });
  return (
    <VinListField
      value={text}
      registration={register('vinText')}
      expected={expected}
      required={required}
    />
  );
}

describe('VinListField – analiza wklejonej listy', () => {
  it('pokazuje liczbę, błędy formatu, duplikaty i ostrzeżenie o cyfrze kontrolnej', () => {
    render(
      <VinHarness
        text={'1M8GDM9AXKP042788\n1m8gdm9axkp042788\nABC\nWVWZZZ1KZAW000001'}
        expected={4}
        required
      />,
    );
    expect(screen.getByText('VIN-ów: 4 z 4')).toBeInTheDocument();
    expect(screen.getByText('powtórzony VIN')).toBeInTheDocument();
    expect(screen.getByText('VIN musi mieć 17 znaków')).toBeInTheDocument();
    expect(screen.getByText('cyfra kontrolna nie zgadza się (ostrzeżenie)')).toBeInTheDocument();
    expect(screen.getByLabelText(/Numery VIN/)).toBeRequired();
  });

  it('przy dostawie pole jest opcjonalne i bez listy problemów dla poprawnych VIN-ów', () => {
    render(<VinHarness text="1M8GDM9AXKP042788" expected={3} required={false} />);
    expect(screen.getByText('(opcjonalne)')).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });
});
