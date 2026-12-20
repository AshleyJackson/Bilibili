// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONTENT_SCRIPT_ELEMENT_ID } from '$lib/constants';

async function startSeed(doc: Document) {
	vi.resetModules();
	const addEventListener = vi.fn();
	vi.stubGlobal('window', { document: doc, location: new URL('https://www.bilibili.com/'), addEventListener });
	vi.stubGlobal('chrome', {
		runtime: {
			getManifest: () => ({ name: 'Test extension', version: '1.2.3' }),
			getURL: (path: string) => `chrome-extension://test/${path.replace(/^\//, '')}`
		}
	});
	await import('./seed');
	return addEventListener;
}

afterEach(() => vi.unstubAllGlobals());

describe('seed startup', () => {
	it.each(['application/xml', 'image/svg+xml'] as const)('leaves %s documents untouched', async (type) => {
		const doc = new DOMParser().parseFromString('<root/>', type);
		const listen = await startSeed(doc);
		expect(doc.documentElement.childElementCount).toBe(0);
		expect(listen).not.toHaveBeenCalled();
	});

	it.each(['text/html', 'application/xhtml+xml'] as const)('injects the versioned module into %s', async (type) => {
		const doc = new DOMParser().parseFromString('<html xmlns="http://www.w3.org/1999/xhtml"><head/><body/></html>', type);
		await startSeed(doc);
		const script = doc.getElementById(CONTENT_SCRIPT_ELEMENT_ID) as HTMLScriptElement;
		expect(script.parentNode).toBe(doc.head);
		expect(script.type).toBe('module');
		expect(script.src).toBe('chrome-extension://test/bilibili-helper-content-script.js?v=1.2.3');
		expect(JSON.parse(script.dataset.internals!)).toEqual({
			manifest: { name: 'Test extension', version: '1.2.3' },
			baseUrl: 'chrome-extension://test'
		});
	});
});
