import { render, screen } from '@testing-library/react';
import { pl } from '../i18n/pl';
import { App } from './App';

function mockFetch(response: Response | Error) {
  return vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(() =>
      response instanceof Error ? Promise.reject(response) : Promise.resolve(response),
    );
}

const healthyBody = {
  status: 'ok',
  uptimeSeconds: 5,
  timestamp: '2026-11-21T12:00:00.000Z',
  version: 'test',
  checks: { database: 'up' },
};

describe('App', () => {
  it('wyświetla nazwę aplikacji po polsku', () => {
    mockFetch(new Response(JSON.stringify(healthyBody)));
    render(<App />);
    expect(screen.getByRole('heading', { level: 1, name: pl.app.name })).toBeInTheDocument();
  });

  it('pokazuje działające API tekstem, nie tylko kolorem', async () => {
    mockFetch(new Response(JSON.stringify(healthyBody)));
    render(<App />);
    expect(await screen.findByText(pl.system.apiOk)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveAttribute('data-state', 'ok');
  });

  it('informuje o braku połączenia z API', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockFetch(new Error('network'));
    render(<App />);
    expect(await screen.findByText(pl.system.apiDown)).toBeInTheDocument();
  });

  it('odrzuca odpowiedź niezgodną ze wspólnym schematem', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockFetch(new Response(JSON.stringify({ status: 'weird' })));
    render(<App />);
    expect(await screen.findByText(pl.system.apiDown)).toBeInTheDocument();
  });
});
