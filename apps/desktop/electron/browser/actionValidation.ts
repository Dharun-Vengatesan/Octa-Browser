export interface FieldDescriptor {
  type?: string;
  name?: string;
  id?: string;
  autocomplete?: string;
  ariaLabel?: string;
}

const SENSITIVE_FIELD_PATTERNS = [
  'password',
  'passcode',
  'pin',
  'cvv',
  'cvc',
  'cc-number',
  'cc-csc',
  'cc-exp',
  'cardnumber',
  'card-number',
  'ssn',
  'secret',
  'token',
  'otp'
];

const SENSITIVE_ACTION_PATTERNS = [
  'buy',
  'purchase',
  'checkout',
  'pay ',
  'pay now',
  'place order',
  'confirm payment',
  'delete account',
  'deactivate',
  'send message',
  'transfer'
];

export function isSensitiveFieldDescriptor(field: FieldDescriptor): {
  sensitive: boolean;
  reason?: string;
} {
  const typeLower = (field.type ?? '').toLowerCase();
  if (typeLower === 'password' || typeLower === 'hidden') {
    return {
      sensitive: true,
      reason: `Refused automated access to input type="${typeLower}".`
    };
  }

  const combined = [field.name, field.id, field.autocomplete, field.ariaLabel]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  for (const pattern of SENSITIVE_FIELD_PATTERNS) {
    if (combined.includes(pattern)) {
      return {
        sensitive: true,
        reason: `Refused automated access to sensitive credential/payment field matching "${pattern}".`
      };
    }
  }

  return { sensitive: false };
}

export function isSensitiveActionTarget(textOrSelector: string): {
  sensitive: boolean;
  reason?: string;
} {
  const lower = textOrSelector.toLowerCase().trim();
  for (const pattern of SENSITIVE_ACTION_PATTERNS) {
    if (lower.includes(pattern)) {
      return {
        sensitive: true,
        reason: `Action target "${textOrSelector}" matches sensitive operation "${pattern.trim()}" and requires explicit user confirmation.`
      };
    }
  }
  return { sensitive: false };
}

export function clampScrollAmount(amountPx?: number): number {
  if (typeof amountPx !== 'number' || Number.isNaN(amountPx)) {
    return 500;
  }
  return Math.max(100, Math.min(Math.round(amountPx), 2000));
}
