export const PRODUCT_FAMILY_MAX_LENGTH = 100;

export function normalizeProductFamily(value: string) {
  return value.normalize('NFC').trim().replace(/\s+/gu, ' ') || null;
}

export function productFamilyKey(value: string | null) {
  return value?.toLowerCase() ?? null;
}
