/**
 * This file is part of the NocoBase (R) project.
 * Copyright (c) 2020-2024 NocoBase Co., Ltd.
 * Authors: NocoBase Team.
 *
 * This project is dual-licensed under AGPL-3.0 and NocoBase Commercial License.
 * For more information, please refer to: https://www.nocobase.com/agreement.
 */

import { useEffect } from 'react';

export interface UseViewportOptions {
  enabled?: boolean;
  viewportFit?: 'auto' | 'contain' | 'cover';
}

export const DEFAULT_VIEWPORT_CONTENT = 'width=device-width, initial-scale=1.0';

export function getViewportContent(options?: Pick<UseViewportOptions, 'viewportFit'>): string {
  if (options?.viewportFit) {
    return `${DEFAULT_VIEWPORT_CONTENT}, viewport-fit=${options.viewportFit}`;
  }
  return DEFAULT_VIEWPORT_CONTENT;
}

export function useViewport(options: UseViewportOptions = {}) {
  const { enabled = true, viewportFit } = options;

  useEffect(() => {
    if (!enabled || typeof document === 'undefined' || !document.head) {
      return;
    }

    let meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    const created = !meta;
    const previousContent = meta?.content ?? '';

    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'viewport';
      document.head.insertBefore(meta, document.head.firstChild);
    }

    meta.content = getViewportContent({ viewportFit });

    return () => {
      if (!meta) {
        return;
      }
      if (created) {
        meta.remove();
      } else {
        meta.content = previousContent;
      }
    };
  }, [enabled, viewportFit]);
}
