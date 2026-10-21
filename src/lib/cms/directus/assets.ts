import type { ImageAsset } from '@/lib/cms/types';
import { CmsDataError } from '@/lib/cms/directus/errors';
import type { DirectusFile } from '@/lib/cms/directus/schema';

const positiveDimension = (
  value: unknown,
  field: 'width' | 'height',
  context: string,
): number => {
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    throw new CmsDataError(context, `asset ${field} must be a positive stored integer`);
  }
  return value;
};

export const buildDirectusUpstreamAssetUrl = (
  directusUrl: string,
  fileId: string,
  width: number,
  height: number,
): string => {
  let url: URL;
  try {
    url = new URL(
      `${directusUrl.replace(/\/+$/, '')}/assets/${encodeURIComponent(fileId)}`,
    );
  } catch (cause) {
    throw new CmsDataError('DIRECTUS_URL', 'must be an absolute URL', { cause });
  }
  url.searchParams.set('width', String(width));
  url.searchParams.set('height', String(height));
  url.searchParams.set('fit', 'cover');
  url.searchParams.set('format', 'webp');
  return url.toString();
};

export const buildDirectusAssetUrl = (
  directusUrl: string,
  fileId: string,
  width: number,
  height: number,
): string => {
  // The proxy caps transform dimensions at 4096; keep the CMS intrinsic
  // dimensions on ImageAsset unchanged while requesting the largest supported variant.
  const scale = Math.min(1, 4096 / Math.max(width, height));
  const boundedWidth = Math.max(1, Math.round(width * scale));
  const boundedHeight = Math.max(1, Math.round(height * scale));
  const upstream = new URL(
    buildDirectusUpstreamAssetUrl(directusUrl, fileId, boundedWidth, boundedHeight),
  );
  return `/api/cms-images/${encodeURIComponent(fileId)}${upstream.search}`;
};

export const thumbnailAssetUrl = (src: string, maxEdge: number): string => {
  if (!Number.isInteger(maxEdge) || maxEdge <= 0) return src;

  let url: URL;
  try {
    url = new URL(src, 'https://finefoods.invalid');
  } catch {
    return src;
  }

  if (url.origin !== 'https://finefoods.invalid' || !/^\/api\/cms-images\/[^/]+$/.test(url.pathname)) {
    return src;
  }

  const width = Number(url.searchParams.get('width'));
  const height = Number(url.searchParams.get('height'));
  if (!Number.isInteger(width) || width <= 0 || !Number.isInteger(height) || height <= 0) {
    return src;
  }

  const scale = Math.min(1, maxEdge / Math.max(width, height));
  url.searchParams.set('width', String(Math.max(1, Math.round(width * scale))));
  url.searchParams.set('height', String(Math.max(1, Math.round(height * scale))));
  return `${url.pathname}${url.search}`;
};

export const mapImageAsset = (
  value: unknown,
  altValue: unknown,
  directusUrl: string,
  context: string,
): ImageAsset => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new CmsDataError(context, 'asset relation must be expanded');
  }
  const file = value as Partial<DirectusFile>;
  if (typeof file.id !== 'string' || file.id.length === 0) {
    throw new CmsDataError(context, 'asset id is required');
  }
  const width = positiveDimension(file.width, 'width', context);
  const height = positiveDimension(file.height, 'height', context);
  if (typeof altValue !== 'string' || altValue.trim().length === 0) {
    throw new CmsDataError(context, 'localized asset alt text is required');
  }
  return {
    src: buildDirectusAssetUrl(directusUrl, file.id, width, height),
    width,
    height,
    alt: altValue.trim(),
  };
};
