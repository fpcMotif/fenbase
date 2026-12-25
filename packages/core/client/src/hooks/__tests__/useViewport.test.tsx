/**
 * This file is part of the NocoBase (R) project.
 * Copyright (c) 2020-2024 NocoBase Co., Ltd.
 * Authors: NocoBase Team.
 *
 * This project is dual-licensed under AGPL-3.0 and NocoBase Commercial License.
 * For more information, please refer to: https://www.nocobase.com/agreement.
 */

import { render } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_VIEWPORT_CONTENT, getViewportContent, useViewport, type UseViewportOptions } from '../useViewport';

function ViewportHarness({ options }: { options?: UseViewportOptions }) {
  useViewport(options);
  return null;
}

describe('useViewport', () => {
  afterEach(() => {
    document.querySelectorAll('meta[name="viewport"]').forEach((node) => node.remove());
  });

  it('builds zoom-safe viewport content with optional viewport-fit', () => {
    expect(getViewportContent()).toBe(DEFAULT_VIEWPORT_CONTENT);
    expect(getViewportContent({ viewportFit: 'cover' })).toBe(
      'width=device-width, initial-scale=1.0, viewport-fit=cover',
    );
  });

  it('creates a zoom-safe viewport meta tag and removes it on unmount', () => {
    const { unmount } = render(<ViewportHarness />);

    const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    expect(meta).not.toBeNull();
    expect(meta?.content).toBe('width=device-width, initial-scale=1.0');

    unmount();
    expect(document.querySelector('meta[name="viewport"]')).toBeNull();
  });

  it('updates an existing viewport meta tag and restores its content on unmount', () => {
    const existing = document.createElement('meta');
    existing.name = 'viewport';
    existing.content = 'width=device-width, initial-scale=1.0';
    document.head.appendChild(existing);

    const { unmount } = render(<ViewportHarness options={{ viewportFit: 'cover' }} />);
    expect(existing.content).toBe('width=device-width, initial-scale=1.0, viewport-fit=cover');

    unmount();
    expect(existing.content).toBe('width=device-width, initial-scale=1.0');
  });

  it('does not modify viewport meta tag when disabled', () => {
    render(<ViewportHarness options={{ enabled: false, viewportFit: 'cover' }} />);
    expect(document.querySelector('meta[name="viewport"]')).toBeNull();
  });
});
