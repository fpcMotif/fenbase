import type { ThemeConfig } from 'antd';

// Wrap pending buttons in this theme: with antd motion on, a fast rejection can freeze a Button's loading icon
// (enforced by fenbase/loading-button-without-motion).
export const withoutMotion: ThemeConfig = { token: { motion: false } };

export async function runPendingAction<T>(
  setPending: (pending: boolean) => void,
  action: () => Promise<T>,
): Promise<T> {
  setPending(true);
  try {
    return await action();
  } finally {
    setPending(false);
  }
}
