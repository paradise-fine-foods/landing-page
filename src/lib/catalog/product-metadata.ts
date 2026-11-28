import type { ProductStorage } from '@/lib/cms/types';

export const formatProductStorage = ({ label, temperature }: ProductStorage): string =>
  [label.trim(), temperature.trim()].filter(Boolean).join(' · ') || '—';
