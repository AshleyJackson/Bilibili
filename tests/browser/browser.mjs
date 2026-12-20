import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { vi } from 'vitest';
import CDP from 'chrome-remote-interface';

const exec = promisify(execFile);

export async function launchBrowser({ build, profile, downloads, session, route }) {
	const agent = async (...args) =>
		(await exec('agent-browser', ['--session', session, ...args], { timeout: 32_000 })).stdout.trim();
	const flags = ['--headless=new', '--disable-background-networking', '--proxy-server=http://127.0.0.1:9'];
	if (process.env.E2E_NO_SANDBOX === '1') flags.push('--no-sandbox');
	await agent(
		'--extension',
		build,
		'--profile',
		profile,
		'--download-path',
		downloads,
		'--args',
		flags.join(','),
		'open',
		'about:blank'
	);
	let client;
	async function close() {
		try {
			await client?.close();
		} finally {
			await agent('close');
		}
	}
	try {
		client = await CDP({ target: await agent('get', 'cdp-url'), local: true });
		const targets = await vi.waitFor(
			async () => {
				const { targetInfos } = await client.Target.getTargets();
				const page = targetInfos.find((t) => t.type === 'page' && t.url === 'about:blank');
				const worker = targetInfos.find(
					(t) => t.type === 'service_worker' && t.url.endsWith('/bilibili-helper-service-worker.js')
				);
				if (!page || !worker) throw new Error('The built extension has not started its service worker');
				return [page, worker];
			},
			{ timeout: 10_000 }
		);
		for (const { targetId, type } of targets) {
			const { sessionId } = await client.Target.attachToTarget({ targetId, flatten: true });
			client.Fetch.requestPaused(sessionId, ({ requestId, request }) => {
				const response = route(request.url, type);
				if (!response) return client.Fetch.failRequest({ requestId, errorReason: 'BlockedByClient' }, sessionId);
				return client.Fetch.fulfillRequest(
					{
						requestId,
						responseCode: response.status ?? 200,
						responseHeaders: [
							{ name: 'Content-Type', value: response.mime },
							{ name: 'Content-Length', value: String(response.body.length) }
						],
						body: response.body.toString('base64')
					},
					sessionId
				);
			});
			await client.Fetch.enable({ patterns: [{ urlPattern: 'https://*' }, { urlPattern: 'http://*' }] }, sessionId);
		}
		return { agent, close };
	} catch (err) {
		await close();
		throw err;
	}
}
