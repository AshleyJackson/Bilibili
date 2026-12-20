import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		include: ['tests/browser/*.test.mjs'],
		hookTimeout: 45_000,
		testTimeout: 60_000
	}
});
