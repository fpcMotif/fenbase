import React, { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { I18nextProvider, useTranslation } from 'react-i18next';
import demoI18n from '../i18n';

function DemoStatusBanner() {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);

  return (
    <section aria-label="demo-status-banner">
      <h2>{t('app.title')}</h2>
      <button type="button" onClick={() => setExpanded((current) => !current)}>
        {expanded ? 'Hide details' : 'Show details'}
      </button>
      {expanded && <p data-testid="demo-banner-detail">DOM test environment ready</p>}
    </section>
  );
}

afterEach(() => {
  cleanup();
});

describe('demo jsdom test environment', () => {
  it('renders React components and handles DOM interactions in jsdom', () => {
    expect(typeof window).toBe('object');
    expect(typeof document).toBe('object');

    render(
      <I18nextProvider i18n={demoI18n}>
        <DemoStatusBanner />
      </I18nextProvider>,
    );

    expect(screen.getByRole('region', { name: 'demo-status-banner' })).toBeTruthy();
    expect(screen.queryByTestId('demo-banner-detail')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Show details' }));

    expect(screen.getByTestId('demo-banner-detail').textContent).toBe('DOM test environment ready');
    expect(screen.getByRole('button', { name: 'Hide details' })).toBeTruthy();
  });
});
