import { describe, expect, it } from 'vitest';
import {
  clampScrollAmount,
  isSensitiveActionTarget,
  isSensitiveFieldDescriptor
} from '../electron/browser/actionValidation';

describe('actionValidation', () => {
  it('blocks password, hidden, payment, and token fields from automated fill', () => {
    expect(isSensitiveFieldDescriptor({ type: 'password', name: 'pw' }).sensitive).toBe(true);
    expect(isSensitiveFieldDescriptor({ type: 'hidden', name: 'csrf' }).sensitive).toBe(true);
    expect(
      isSensitiveFieldDescriptor({ type: 'text', autocomplete: 'cc-number' }).sensitive
    ).toBe(true);
    expect(isSensitiveFieldDescriptor({ type: 'text', name: 'api_secret_token' }).sensitive).toBe(
      true
    );
    expect(
      isSensitiveFieldDescriptor({ type: 'text', name: 'search_query', ariaLabel: 'Search' })
        .sensitive
    ).toBe(false);
  });

  it('requires user confirmation for financial, account, and messaging targets', () => {
    expect(isSensitiveActionTarget('Buy Now').sensitive).toBe(true);
    expect(isSensitiveActionTarget('Proceed to Checkout').sensitive).toBe(true);
    expect(isSensitiveActionTarget('Delete Account').sensitive).toBe(true);
    expect(isSensitiveActionTarget('Send Message').sensitive).toBe(true);
    expect(isSensitiveActionTarget('Read Documentation').sensitive).toBe(false);
  });

  it('clamps scroll amounts safely', () => {
    expect(clampScrollAmount(undefined)).toBe(500);
    expect(clampScrollAmount(10)).toBe(100);
    expect(clampScrollAmount(9999)).toBe(2000);
    expect(clampScrollAmount(750)).toBe(750);
  });
});
