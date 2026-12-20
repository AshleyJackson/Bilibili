const site = 'https://www.bilibili.com';
const cdn = 'https://upos-test.bilivideo.com';

export const pages = {
	file: `${site}/video/BVFile`,
	dash: `${site}/video/BVDash`,
	retry: `${site}/video/BVRetry`
};

function videoPage(title, streams) {
	const videoData = { aid: 1, bvid: 'BVFixture', cid: 2, title, pages: [{ page: 1, part: title, cid: 2 }] };
	return `<!doctype html><meta charset="utf-8"><title>${title}</title>
		<script>window.__INITIAL_STATE__=${JSON.stringify({ videoData })};window.__playinfo__=${JSON.stringify({ data: streams })};</script>
		<div id="bilibili-player"><div class="bpx-player-ctrl-quality"></div></div>
		<div class="bpx-player-ctrl-quality-menu"><span class="bpx-state-active" data-value="80"></span></div>`;
}

export function fixtureRoutes(media) {
	const single = (file) => ({ durl: [{ url: `${cdn}/${file}.mp4`, size: media.file.length }] });
	const dash = {
		dash: {
			video: [{ id: 80, base_url: `${cdn}/video.m4s`, size: media.video.length }],
			audio: [{ id: 30280, base_url: `${cdn}/audio.m4s`, size: media.audio.length }]
		}
	};
	const documents = new Map([
		[pages.file, videoPage('Direct fixture', single('file'))],
		[pages.dash, videoPage('DASH fixture', dash)],
		[pages.retry, videoPage('Retry fixture', single('retry'))]
	]);
	const streams = new Map([
		[`${cdn}/file.mp4`, media.file],
		[`${cdn}/video.m4s`, media.video],
		[`${cdn}/audio.m4s`, media.audio],
		[`${cdn}/retry.mp4`, media.file]
	]);
	let retryAttempts = 0;
	return (url, target) => {
		if (target === 'page' && documents.has(url)) {
			return { mime: 'text/html; charset=utf-8', body: Buffer.from(documents.get(url)) };
		}
		// Only the real extension service worker may retrieve the fixture streams.
		if (target !== 'service_worker' || !streams.has(url)) return null;
		if (url === `${cdn}/retry.mp4` && retryAttempts++ === 0) {
			return { status: 404, mime: 'text/plain', body: Buffer.from('Unavailable') };
		}
		return { mime: 'video/mp4', body: streams.get(url) };
	};
}
