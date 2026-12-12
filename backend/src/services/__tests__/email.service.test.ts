/**
 * Email Service Tests
 *
 * Test cases:
 * - EM-001: Check email configuration status
 * - EM-002: Send user invitation email - configured
 * - EM-003: Send user invitation email - not configured
 * - EM-004: Send test email
 * - EM-005: Handle email send failure
 * - EM-006: Email content sanitization (XSS prevention)
 * - EM-008: Account invitation email carries no sender-typed link
 */

// Mock nodemailer BEFORE any imports
const mockSendMail = jest.fn().mockResolvedValue({ messageId: 'test-id' });
const mockCreateTransport = jest.fn().mockReturnValue({
  sendMail: mockSendMail,
});

jest.mock('nodemailer', () => ({
  createTransport: mockCreateTransport,
}));

// Mock logger
jest.mock('../../config/logger', () => ({
  __esModule: true,
  default: {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  },
}));

// We need to control config.email for tests
let mockEmailConfig = {
  host: 'smtp.example.com',
  port: 587,
  secure: false,
  user: 'testuser',
  password: 'testpass',
  from: 'Travel Life <noreply@example.com>',
};

jest.mock('../../config', () => ({
  config: {
    get email() {
      return mockEmailConfig;
    },
    nodeEnv: 'test',
    frontendUrl: 'http://localhost:3000',
  },
}));

import { emailService } from '../email.service';

describe('EmailService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Reset to configured state
    mockEmailConfig = {
      host: 'smtp.example.com',
      port: 587,
      secure: false,
      user: 'testuser',
      password: 'testpass',
      from: 'Travel Life <noreply@example.com>',
    };
  });

  // ============================================================
  // EM-001: Check email configuration status
  // ============================================================
  describe('EM-001: Email configuration check', () => {
    it('should return true when email is fully configured', () => {
      expect(emailService.isConfigured()).toBe(true);
    });

    it('should return false when host is missing', () => {
      mockEmailConfig = { ...mockEmailConfig, host: '' };
      expect(emailService.isConfigured()).toBe(false);
    });

    it('should return false when user is missing', () => {
      mockEmailConfig = { ...mockEmailConfig, user: '' };
      expect(emailService.isConfigured()).toBe(false);
    });

    it('should return false when password is missing', () => {
      mockEmailConfig = { ...mockEmailConfig, password: '' };
      expect(emailService.isConfigured()).toBe(false);
    });
  });

  // ============================================================
  // EM-002: Send user invitation email - configured
  // ============================================================
  describe('EM-002: Send invitation - configured', () => {
    it('should send an invitation email successfully', async () => {
      const result = await emailService.sendUserInvitation({
        recipientEmail: 'newuser@example.com',
        inviterName: 'TestUser',
        hasPersonalMessage: true,
        acceptUrl: 'http://localhost:3000/accept-invite?token=abc123',
        expiresAt: new Date('2025-06-01'),
      });

      expect(result).toBe(true);
      expect(mockSendMail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'newuser@example.com',
          subject: expect.stringContaining('TestUser'),
          text: expect.stringContaining('Travel Life'),
          html: expect.stringContaining('Travel Life'),
        })
      );
    });

    it('should include inviter name in subject', async () => {
      await emailService.sendUserInvitation({
        recipientEmail: 'user@example.com',
        inviterName: 'John',
        acceptUrl: 'http://localhost:3000/accept-invite?token=abc',
        expiresAt: new Date(),
      });

      const sentOptions = mockSendMail.mock.calls[0][0];
      expect(sentOptions.subject).toContain('John');
    });

    it('should use generic subject when no inviter name', async () => {
      await emailService.sendUserInvitation({
        recipientEmail: 'user@example.com',
        acceptUrl: 'http://localhost:3000/accept-invite?token=abc',
        expiresAt: new Date(),
      });

      const sentOptions = mockSendMail.mock.calls[0][0];
      expect(sentOptions.subject).toContain('invited');
    });

    it('should include accept URL in email body', async () => {
      const acceptUrl = 'http://localhost:3000/accept-invite?token=abc123';

      await emailService.sendUserInvitation({
        recipientEmail: 'user@example.com',
        acceptUrl,
        expiresAt: new Date(),
      });

      const sentOptions = mockSendMail.mock.calls[0][0];
      expect(sentOptions.text).toContain(acceptUrl);
      expect(sentOptions.html).toContain(acceptUrl);
    });

    it('should say there is a personal message, without including it', async () => {
      await emailService.sendUserInvitation({
        recipientEmail: 'user@example.com',
        inviterName: 'John',
        hasPersonalMessage: true,
        acceptUrl: 'http://localhost:3000/accept-invite?token=abc',
        expiresAt: new Date(),
      });

      const sentOptions = mockSendMail.mock.calls[0][0];
      expect(sentOptions.text).toContain('John also left you a message. Open the invitation to read it.');
      expect(sentOptions.html).toContain('John also left you a message. Open the invitation to read it.');
    });

    it('should not mention a message when there is none', async () => {
      await emailService.sendUserInvitation({
        recipientEmail: 'user@example.com',
        inviterName: 'John',
        acceptUrl: 'http://localhost:3000/accept-invite?token=abc',
        expiresAt: new Date(),
      });

      const sentOptions = mockSendMail.mock.calls[0][0];
      expect(sentOptions.text).not.toContain('left you a message');
      expect(sentOptions.html).not.toContain('left you a message');
    });

    it('should include expiry date in email body', async () => {
      const expiresAt = new Date('2025-12-25');

      await emailService.sendUserInvitation({
        recipientEmail: 'user@example.com',
        acceptUrl: 'http://localhost:3000/accept-invite?token=abc',
        expiresAt,
      });

      const sentOptions = mockSendMail.mock.calls[0][0];
      expect(sentOptions.text).toContain('December');
      expect(sentOptions.text).toContain('25');
    });
  });

  // ============================================================
  // EM-003: Send invitation - not configured
  // ============================================================
  describe('EM-003: Send invitation - not configured', () => {
    it('should return false when email is not configured', async () => {
      mockEmailConfig = { ...mockEmailConfig, host: '', user: '', password: '' };

      const result = await emailService.sendUserInvitation({
        recipientEmail: 'user@example.com',
        acceptUrl: 'http://localhost:3000/accept-invite?token=abc',
        expiresAt: new Date(),
      });

      expect(result).toBe(false);
      expect(mockSendMail).not.toHaveBeenCalled();
    });
  });

  // ============================================================
  // EM-004: Send test email
  // ============================================================
  describe('EM-004: Send test email', () => {
    it('should send a test email', async () => {
      const result = await emailService.sendTestEmail('admin@example.com');

      expect(result).toBe(true);
      expect(mockSendMail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'admin@example.com',
          subject: expect.stringContaining('Test'),
        })
      );
    });

    it('should return false when email not configured', async () => {
      mockEmailConfig = { ...mockEmailConfig, host: '' };

      const result = await emailService.sendTestEmail('admin@example.com');

      expect(result).toBe(false);
    });
  });

  // ============================================================
  // EM-005: Handle email send failure
  // ============================================================
  describe('EM-005: Email send failure', () => {
    it('should return false when sendMail throws an error', async () => {
      mockSendMail.mockRejectedValueOnce(new Error('SMTP connection failed'));

      const result = await emailService.sendUserInvitation({
        recipientEmail: 'user@example.com',
        acceptUrl: 'http://localhost:3000/accept-invite?token=abc',
        expiresAt: new Date(),
      });

      expect(result).toBe(false);
    });

    it('should not throw when sendMail fails', async () => {
      mockSendMail.mockRejectedValueOnce(new Error('Network error'));

      await expect(
        emailService.sendUserInvitation({
          recipientEmail: 'user@example.com',
          acceptUrl: 'http://localhost:3000/accept-invite?token=abc',
          expiresAt: new Date(),
        })
      ).resolves.toBe(false);
    });
  });

  // ============================================================
  // EM-006: Email content sanitization
  // ============================================================
  describe('EM-006: Content sanitization', () => {
    it('should sanitize HTML characters in inviter name', async () => {
      await emailService.sendUserInvitation({
        recipientEmail: 'user@example.com',
        inviterName: '<script>alert("xss")</script>',
        acceptUrl: 'http://localhost:3000/accept-invite?token=abc',
        expiresAt: new Date(),
      });

      const sentOptions = mockSendMail.mock.calls[0][0];
      // HTML content should have escaped characters
      expect(sentOptions.html).not.toContain('<script>');
      expect(sentOptions.html).toContain('&lt;script&gt;');
    });

    it('should validate URL scheme in accept URL', async () => {
      await emailService.sendUserInvitation({
        recipientEmail: 'user@example.com',
        acceptUrl: 'javascript:alert(1)',
        expiresAt: new Date(),
      });

      const sentOptions = mockSendMail.mock.calls[0][0];
      // Should not contain the javascript: URL
      expect(sentOptions.html).not.toContain('javascript:');
      expect(sentOptions.html).toContain('#invalid-url');
    });

    it('should strip CRLF from header fields', async () => {
      await emailService.sendUserInvitation({
        recipientEmail: 'user@example.com',
        inviterName: 'User\r\nBcc: hacker@evil.com',
        acceptUrl: 'http://localhost:3000/accept-invite?token=abc',
        expiresAt: new Date(),
      });

      const sentOptions = mockSendMail.mock.calls[0][0];
      // Subject should not contain CRLF
      expect(sentOptions.subject).not.toContain('\r');
      expect(sentOptions.subject).not.toContain('\n');
    });
  });

  // ============================================================
  // EM-008: Account invitation email carries no sender-typed link
  // ============================================================
  describe('EM-008: sendUserInvitation neutralises sender-typed text', () => {
    const ACCEPT = 'http://localhost:3000/accept-invite?token=abc';
    const send = async (over: Record<string, unknown> = {}) => {
      mockSendMail.mockClear();
      await emailService.sendUserInvitation({
        recipientEmail: 'friend@example.com',
        inviterName: 'Sam',
        acceptUrl: ACCEPT,
        expiresAt: new Date('2030-01-01'),
        ...over,
      } as Parameters<typeof emailService.sendUserInvitation>[0]);
      return mockSendMail.mock.calls[0][0] as { to: string; subject: string; text: string; html: string };
    };
    const everything = (m: { subject: string; text: string; html: string }) => `${m.subject}\n${m.text}\n${m.html}`;

    it.each([
      'evil.support/login',
      'EVIL.SUPPORT',
      'http://evil.test/x',
      'hxxp-free host evil.example.org',
      'www.evil.test',
      'evil.xn--p1ai/pay',
      'xn--80ak6aa92e.com',
      'пример.рф/вход',
      'bücher.example',
      'evil。com',
      '192.168.0.1:8080/admin',
      'mail me at boss@evil.support',
      'a\u200b.b\u200bcom/x',
    ])('neutralises %s in the inviter name: subject, text and HTML', async (hostile) => {
      const mail = await send({ inviterName: `Sam ${hostile}`, hasPersonalMessage: true });
      const withoutAccept = everything(mail).split(ACCEPT).join('');
      expect(withoutAccept).not.toMatch(/evil|пример|bücher|xn--|192\.168|boss@/i);
      expect(withoutAccept).toContain('[link removed]');
      const hrefs = mail.html.match(/href="([^"]*)"/g) ?? [];
      expect(hrefs).toHaveLength(2); // the button and the fallback link
      expect(hrefs.every((h) => h === `href="${ACCEPT}"`)).toBe(true);
    });

    it('never includes the inviter email address, even if a caller still passes one', async () => {
      const mail = await send({ inviterEmail: 'sam@evil.support', hasPersonalMessage: true });
      expect(everything(mail)).not.toMatch(/sam@|evil\.support/);
    });

    it('never includes the message text, even if a caller still passes one', async () => {
      const mail = await send({ personalMessage: 'Log in at evil.support/pay or ask MESSAGE-TEXT', hasPersonalMessage: true });
      expect(everything(mail)).not.toMatch(/MESSAGE-TEXT|evil|Log in at/);
      expect(mail.text).toContain('Sam also left you a message. Open the invitation to read it.');
    });

    it('escapes the accept URL in HTML', async () => {
      const mail = await send({ acceptUrl: 'http://localhost:3000/accept-invite?token=abc&x="y"' });
      expect(mail.html).toContain('href="http://localhost:3000/accept-invite?token=abc&amp;x=&quot;y&quot;"');
      expect(mail.html).not.toContain('x="y"');
      expect(mail.text).toContain('token=abc&x="y"');
    });

    it('falls back to Someone when the name is nothing but a link, and keeps the invite subject', async () => {
      const mail = await send({ inviterName: 'https://evil.test/a' });
      expect(mail.subject).toBe('Someone invited you to join Travel Life');
      expect(everything(mail)).not.toContain('evil');
    });

    it('keeps the generic subject when there is no inviter name', async () => {
      const mail = await send({ inviterName: undefined });
      expect(mail.subject).toBe("You've been invited to join Travel Life");
      expect(mail.text).toContain('Someone has invited you');
    });

    it('caps a very long inviter name and keeps the subject on one line', async () => {
      const mail = await send({ inviterName: 'N'.repeat(500) + '\r\nBcc: x@evil.test' });
      expect(mail.subject.length).toBeLessThan(150);
      expect(mail.subject).not.toMatch(/[\r\n]/);
    });

    it.each(['J. Smith', 'Mary-Ann O\'Neil', 'sam_b', 'sam-b', 'Dr. Who'])('keeps the ordinary name %s', async (name) => {
      const mail = await send({ inviterName: name });
      expect(mail.subject).toContain(name);
      expect(mail.text).not.toContain('[link removed]');
    });

    // A one-letter final label is not link-shaped, so "sam.b" is kept. A name like "john.smith" looks
    // like a host and becomes "Someone" (accepted for now: the patterns stay generic).
    it('keeps the username sam.b, which is not link-shaped', async () => {
      const mail = await send({ inviterName: 'sam.b' });
      expect(mail.subject).toBe('sam.b invited you to join Travel Life');
    });

    it('replaces the host-shaped username john.smith with Someone', async () => {
      const mail = await send({ inviterName: 'john.smith' });
      expect(mail.subject).toBe('Someone invited you to join Travel Life');
      expect(everything(mail)).not.toContain('john.smith');
    });
  });

  // ============================================================
  // EM-007: Trip invitation email
  // ============================================================
  describe('EM-007: sendTripInvitation', () => {
    const ACCEPT = 'http://localhost:3000/trip-invite?token=abc';
    const send = async (over: Record<string, unknown> = {}) => {
      mockSendMail.mockClear();
      await emailService.sendTripInvitation({
        recipientEmail: 'friend@example.com',
        inviterName: 'Sam',
        tripTitle: 'Lisbon',
        permissionLevel: 'edit',
        acceptUrl: ACCEPT,
        expiresAt: new Date('2030-01-01'),
        ...over,
      } as Parameters<typeof emailService.sendTripInvitation>[0]);
      return mockSendMail.mock.calls[0][0] as { to: string; subject: string; text: string; html: string };
    };
    const everything = (m: { subject: string; text: string; html: string }) => `${m.subject}\n${m.text}\n${m.html}`;

    it('links to the invitation page and escapes every interpolated value', async () => {
      const mail = await send({
        inviterName: '<b>Sam</b>\r\nBcc: x@evil.test',
        tripTitle: '"><script>alert(1)</script>',
      });
      expect(mail.to).toBe('friend@example.com');
      expect(mail.subject).not.toMatch(/[\r\n]/);
      expect(mail.html).not.toContain('<script>');
      expect(mail.html).toContain('&lt;script&gt;');
      expect(mail.text).toContain(ACCEPT);
      expect(mail.html).toContain(ACCEPT);
    });

    it('refuses a non-http link rather than putting it in the email', async () => {
      const mail = await send({ acceptUrl: 'javascript:alert(1)' });
      expect(mail.html).not.toContain('javascript:');
    });

    it('never puts the personal message in the email, only that there is one', async () => {
      const mail = await send({ hasPersonalMessage: true });
      expect(mail.text).toContain('left you a message');
      expect(mail.html).toContain('left you a message');
      const without = await send({ hasPersonalMessage: false });
      expect(without.text).not.toContain('left you a message');
    });

    it.each([
      'evil.support/login',
      'EVIL.SUPPORT',
      'http://evil.test/x',
      'hxxp-free host evil.example.org',
      'www.evil.test',
      'evil.xn--p1ai/pay',
      'xn--80ak6aa92e.com',
      'пример.рф/вход',
      'bücher.example',
      'evil。com',
      '192.168.0.1:8080/admin',
      'mail me at boss@evil.support',
      'a\u200b.b\u200bcom/x',
    ])('neutralises %s in the trip title, the inviter name, subject, text and HTML', async (hostile) => {
      const mail = await send({ tripTitle: `Trip ${hostile} now`, inviterName: `Sam ${hostile}` });
      const all = everything(mail);
      const withoutAccept = all.split(ACCEPT).join('');
      // No host-looking run survives anywhere outside the single accept URL.
      expect(withoutAccept).not.toMatch(/evil|пример|bücher|xn--|192\.168|boss@/i);
      expect(withoutAccept).toContain('[link removed]');
      expect(mail.html.match(/href="/g)?.length).toBe(2); // the button and the fallback, both the accept URL
      expect(mail.html.match(/href="([^"]*)"/g)?.every((h) => h === `href="${ACCEPT}"`)).toBe(true);
    });

    it.each(['St. Louis', 'Italy 2.0', 'Mr. & Mrs. Smith', 'U.S. road trip', 'D.C. weekend', 'Rome, Paris & Nice'])(
      'keeps the ordinary title %s',
      async (title) => {
        const mail = await send({ tripTitle: title });
        expect(mail.subject).toContain(title);
        expect(mail.text).not.toContain('[link removed]');
      }
    );

    it('falls back when a value is nothing but a link', async () => {
      const mail = await send({ tripTitle: 'https://evil.test/a', inviterName: 'evil.support' });
      expect(mail.subject).toBe('Someone invited you to the trip "a trip"');
      expect(mail.subject).not.toContain('evil');
    });

    it('caps a very long inviter name and trip title', async () => {
      const mail = await send({ inviterName: 'N'.repeat(500), tripTitle: 'T'.repeat(500) });
      expect(mail.subject.length).toBeLessThan(220);
    });
  });
});
