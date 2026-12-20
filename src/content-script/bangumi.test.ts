// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://www.bilibili.com/bangumi/play/ep1"}
import { expect, it, vi } from 'vitest';
import { fetchBangumiPlayUrl } from '$lib/bilibili-api';
import { showDownloadInfo } from '$lib/host';
import { ErrorCode } from '$lib/schemas';

vi.mock('$lib/bilibili-api', () => ({ fetchBangumiPlayUrl: vi.fn(), fetchUgcPlayUrl: vi.fn() }));
vi.mock('$lib/host', () => ({ showDownloadInfo: vi.fn(), log: vi.fn(), clearLogs: vi.fn() }));
vi.mock('$lib/ffmpeg', () => ({ setupCleanup: vi.fn() }));
vi.mock('$lib/utils', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/utils')>()),
	waitForElement: vi.fn().mockResolvedValue(null)
}));

it('shows a recoverable error for incomplete episode data, then refreshes a valid episode', async () => {
	const xhr = window.XMLHttpRequest;
	vi.useFakeTimers();
	try {
		document.title = 'Series - Bilibili';
		const episode = { episode_id: 42, index_title: 'E2', long_title: 'Next episode' };
		const durl = [{ url: 'https://example.com/test.mp4' }];
		vi.mocked(fetchBangumiPlayUrl).mockResolvedValue({ code: ErrorCode.OK, durl });
		vi.stubGlobal('__PLAYURL_HYDRATE_DATA__', { result: null });
		await import('./main');
		await vi.advanceTimersByTimeAsync(3000);
		const missing = { code: ErrorCode.INVALID_RESPONSE, title: 'Series', message: '未能获取番剧分集信息' };
		expect(showDownloadInfo).toHaveBeenLastCalledWith(missing);

		for (const [i, result] of [{ arc: { cid: 5 } }, { supplement: { ogv_episode_info: episode } }].entries()) {
			vi.mocked(showDownloadInfo).mockClear();
			vi.stubGlobal('__PLAYURL_HYDRATE_DATA__', { result });
			history.replaceState(null, '', `/bangumi/play/ep${i + 2}`);
			await vi.advanceTimersByTimeAsync(1001);
			expect(showDownloadInfo).toHaveBeenLastCalledWith(missing);
		}
		expect(fetchBangumiPlayUrl).not.toHaveBeenCalled();

		vi.stubGlobal('__PLAYURL_HYDRATE_DATA__', { result: { supplement: { ogv_episode_info: episode }, arc: { cid: 5 } } });
		history.replaceState(null, '', '/bangumi/play/ep42');
		await vi.advanceTimersByTimeAsync(1001);
		expect(fetchBangumiPlayUrl).toHaveBeenCalledWith(42, 5, 120);
		expect(showDownloadInfo).toHaveBeenLastCalledWith(expect.objectContaining({ code: 0, title: 'Series_E2_Next episode', durl }));
	} finally {
		window.XMLHttpRequest = xhr;
		vi.useRealTimers();
		vi.unstubAllGlobals();
	}
});
