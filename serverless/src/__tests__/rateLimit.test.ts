import { describe, it, expect } from 'vitest';
import { checkRateLimit } from '../security/rateLimit';

describe('Rate Limiting', () => {
	it('allows requests within limit and throttles when exceeded', () => {
		const testIp = '192.0.2.42';
		for (let i = 0; i < 5; i++) {
			expect(checkRateLimit(testIp, 5, 10000)).toBe(true);
		}
		// 6th request should fail
		expect(checkRateLimit(testIp, 5, 10000)).toBe(false);
	});
});
