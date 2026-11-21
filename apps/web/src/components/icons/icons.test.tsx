import { render, screen } from '@testing-library/react';
import { Icon } from './Icon';
import { IconSetContext } from './icon-set';
import { ICON_NAMES } from './names';

describe('Icon', () => {
  it.each(['lucide', 'sygnal'] as const)('zestaw %s ma wszystkie ikony z listy', (set) => {
    const { container } = render(
      <>
        {ICON_NAMES.map((name) => (
          <Icon key={name} name={name} set={set} />
        ))}
      </>,
    );
    const rendered = [...container.querySelectorAll('svg')].map((svg) =>
      svg.getAttribute('data-icon'),
    );
    expect(rendered).toEqual([...ICON_NAMES]);
    // Każda ikona ma treść (ścieżki/kształty), nie pusty SVG.
    for (const svg of container.querySelectorAll('svg'))
      expect(svg.childElementCount).toBeGreaterThan(0);
  });

  it('bez etykiety jest dekoracyjna, z etykietą – obrazem z nazwą', () => {
    const { container } = render(
      <>
        <Icon name="truck" />
        <Icon name="warning" label="Ostrzeżenie" />
      </>,
    );
    expect(container.querySelector('[data-icon="truck"]')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('img', { name: 'Ostrzeżenie' })).toBeInTheDocument();
  });

  it('zestaw bierze z kontekstu, a jawny prop ma pierwszeństwo', () => {
    const { container } = render(
      <IconSetContext.Provider value="sygnal">
        <Icon name="check" />
        <Icon name="close" set="lucide" />
      </IconSetContext.Provider>,
    );
    // Zestaw „Sygnał” ma kwadratowe zakończenia linii.
    expect(container.querySelector('[data-icon="check"]')).toHaveAttribute(
      'stroke-linecap',
      'square',
    );
    expect(container.querySelector('[data-icon="close"]')).toHaveAttribute(
      'stroke-linecap',
      'round',
    );
  });
});
