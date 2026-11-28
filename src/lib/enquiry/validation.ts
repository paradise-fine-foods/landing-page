import { ui } from '@/lib/i18n/ui';
import { isLocale } from '@/lib/i18n/types';
import { isContactMode, requiresEnquiryInterest } from '@/lib/enquiry/modes';
import type { EnquiryInput, EnquiryValidationResult } from '@/lib/enquiry/types';

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isEnquiryInput(input: unknown): input is EnquiryInput {
  if (!input || typeof input !== 'object') return false;
  const fields = input as Record<string, unknown>;
  const { locale, mode, consent } = fields;
  return typeof locale === 'string' && isLocale(locale)
    && (mode === undefined || mode === 'general' || isContactMode(mode))
    && typeof consent === 'boolean'
    && ['name', 'company', 'email', 'phone', 'interest', 'message'].every((key) => typeof fields[key] === 'string')
    && ['productId', 'productRange', 'temperature'].every((key) =>
      fields[key] === undefined || typeof fields[key] === 'string');
}

const trimInput = (input: EnquiryInput): EnquiryInput => ({
  locale: input.locale,
  ...(input.mode ? { mode: input.mode } : {}),
  name: input.name.trim(),
  company: input.company.trim(),
  email: input.email.trim(),
  phone: input.phone.trim(),
  interest: input.interest.trim(),
  message: input.message.trim(),
  consent: input.consent,
  ...(input.productId === undefined ? {} : { productId: input.productId.trim() }),
  ...(input.productRange === undefined ? {} : { productRange: input.productRange.trim() }),
  ...(input.temperature === undefined ? {} : { temperature: input.temperature.trim() }),
});

export const validateEnquiry = (input: EnquiryInput): EnquiryValidationResult => {
  const value = trimInput(input);
  const copy = ui[value.locale].validation;
  const errors: Record<string, string> = {};

  if (!value.name) errors.name = copy.nameRequired;
  if (!value.email) errors.email = copy.emailRequired;
  else if (!emailPattern.test(value.email)) errors.email = copy.emailInvalid;
  if (requiresEnquiryInterest(value.mode) && !value.interest) errors.interest = copy.interestRequired;
  if (!value.message) errors.message = copy.messageRequired;
  if (!value.consent) errors.consent = copy.consentRequired;

  return Object.keys(errors).length > 0
    ? { ok: false, errors }
    : { ok: true, value };
};
