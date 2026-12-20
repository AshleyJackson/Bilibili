import { mkdtemp, mkdir, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { launchBrowser } from './browser.mjs';
import { fixtureRoutes, pages } from './fixtures.mjs';
import { createMedia, decodeBothTracks, trackPackets } from './media.mjs';

let temp, downloads, media, browser;
beforeAll(async () => {
	temp = await mkdtemp(join(tmpdir(), 'bilibili-downloads-'));
	downloads = join(temp, 'downloads');
	await mkdir(downloads);
	media = createMedia(temp);
	browser = await launchBrowser({
		build: fileURLToPath(new URL('../../build', import.meta.url)),
		profile: join(temp, 'profile'),
		downloads,
		route: fixtureRoutes(media),
		session: `${process.env.AGENT_BROWSER_SESSION || 'bilibili'}-downloads-${process.pid}`
	});
});

afterAll(async () => {
	try {
		await browser?.close();
	} finally {
		if (temp) await rm(temp, { recursive: true, force: true });
	}
});

async function openPopup(url) {
	await browser.agent('open', url);
	await browser.agent('wait', '#bilibili-helper-download-btn');
	await browser.agent('click', '#bilibili-helper-download-btn');
}

async function clickDownload(label, kind, expectedStatus = 'done') {
	await browser.agent('find', 'role', 'button', 'click', '--name', label, '--exact');
	const row = `document.getElementById('bilibili-helper-popup')?.shadowRoot?.querySelector('[data-row^="${kind}:"]')`;
	await browser.agent('wait', '--fn', `['done','error'].includes(${row}?.dataset.status)`);
	const { data } = JSON.parse(
		await browser.agent('--json', 'eval', `({status: ${row}.dataset.status, message: ${row}.innerText})`)
	);
	expect(data.result.status, data.result.message).toBe(expectedStatus);
	return data.result.message;
}

async function saved(filename) {
	await expect.poll(() => readdir(downloads), { timeout: 8000 }).toContain(filename);
	return join(downloads, filename);
}

function expectBytes(actual, original, label) {
	expect(actual.length, `${label}: byte length`).toBe(original.length);
	expect(actual.equals(original), `${label}: contents differ from the fixture`).toBe(true);
}

async function expectSavedFile(filename, original) {
	expectBytes(await readFile(await saved(filename)), original, filename);
}

it('saves a direct MP4 with the suggested filename and unaltered bytes', async () => {
	expect(media.file.length, 'fixture must span multiple 64 KiB worker messages').toBeGreaterThan(64 * 1024);
	await openPopup(pages.file);
	await clickDownload('下载完整视频', 'file');
	await expectSavedFile('Direct fixture.mp4', media.file);
});

it('saves the separate DASH video and audio files', async () => {
	await openPopup(pages.dash);
	await clickDownload('下载仅画面', 'video');
	await expectSavedFile('DASH fixture_视频.mp4', media.video);
	await clickDownload('下载仅声音', 'audio');
	await expectSavedFile('DASH fixture_音频.m4a', media.audio);
});

it('muxes both original DASH tracks into a playable MP4', async () => {
	await openPopup(pages.dash);
	await clickDownload('下载完整视频', 'merged');
	const path = await saved('DASH fixture.mp4');
	decodeBothTracks(path);
	expectBytes(trackPackets(path, 'v'), media.videoTrack, 'merged video track');
	expectBytes(trackPackets(path, 'a'), media.audioTrack, 'merged audio track');
});

it('does not save a failed request and can retry it from the popup', async () => {
	await openPopup(pages.retry);
	const before = (await readdir(downloads)).sort();
	expect(await clickDownload('下载完整视频', 'file', 'error')).toContain('HTTP 404');
	expect((await readdir(downloads)).sort()).toEqual(before);
	await clickDownload('重试', 'file');
	await expectSavedFile('Retry fixture.mp4', media.file);
});
