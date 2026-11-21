import { render, screen } from '@testing-library/react';
import { Icon } from './Icon';
import { ICON_NAMES } from './names';

describe('Icon', () => {
  it('ma wszystkie ikony z listy nazw', () => {
    const { container } = render(
      <>
        {ICON_NAMES.map((name) => (
          <Icon key={name} name={name} />
        ))}
      </>,
    );
    const rendered = [...container.querySelectorAll('svg')].map((svg) =>
      svg.getAttribute('data-icon'),
    );
    expect(rendered).toEqual([...ICON_NAMES]);
    for (const svg of container.querySelectorAll('svg')) {
      expect(svg.childElementCount).toBeGreaterThan(0);
    }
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

  it('pełne koło (poziom „pełne”) jest wypełnione', () => {
    const { container } = render(<Icon name="circleFull" />);
    expect(container.querySelector('svg')).toHaveAttribute('fill', 'currentColor');
  });
});
