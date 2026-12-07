import { describe, expect, it } from 'vitest';
import { formatTransactionAmount } from './payment-utils';
import { hasPermission } from './permissions';

describe('payments: transaction amounts are dollars, not cents', () => {
  it('formats in USD by default', () => {
    expect(formatTransactionAmount(1234.5)).toBe('$1,234.50');
    expect(formatTransactionAmount('25.00')).toBe('$25.00');
  });

  it('uses the given currency', () => {
    expect(formatTransactionAmount(10, 'EUR')).toBe('€10.00');
  });
});

describe('RBAC: chatbot campaign permission spelled either way', () => {
  it('a kebab-case check matches a snake_case grant', () => {
    const user = { role: 'Admin', permissions: ['chatbot_campaign:read'] };
    expect(hasPermission(user, 'chatbot-campaign:read')).toBe(true);
    expect(hasPermission(user, 'chatbot-campaign:delete')).toBe(false);
  });

  it('a snake_case check matches a kebab-case grant', () => {
    const user = { role: 'Admin', permissions: ['chatbot-campaign:update'] };
    expect(hasPermission(user, 'chatbot_campaign:update')).toBe(true);
  });
});
