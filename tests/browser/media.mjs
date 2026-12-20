import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

function ffmpeg(...args) {
	return execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-xerror', ...args], { timeout: 20_000 });
}

export function createMedia(dir) {
	const video = join(dir, 'video.mp4');
	const audio = join(dir, 'audio.mp4');
	const file = join(dir, 'original.mp4');
	const fragmented = ['-movflags', '+frag_keyframe+empty_moov+default_base_moof'];
	ffmpeg(
		'-f',
		'lavfi',
		'-i',
		'testsrc2=size=320x180:rate=24:duration=1',
		'-f',
		'lavfi',
		'-i',
		'sine=frequency=440:duration=1',
		'-map',
		'0:v',
		'-c:v',
		'libx264',
		'-threads',
		'1',
		'-preset',
		'ultrafast',
		'-crf',
		'15',
		...fragmented,
		video,
		'-map',
		'1:a',
		'-c:a',
		'aac',
		...fragmented,
		audio
	);
	ffmpeg('-i', video, '-i', audio, '-map', '0:v', '-map', '1:a', '-c', 'copy', file);
	return {
		video: readFileSync(video),
		audio: readFileSync(audio),
		file: readFileSync(file),
		videoTrack: trackPackets(video, 'v'),
		audioTrack: trackPackets(audio, 'a')
	};
}

export function trackPackets(path, type) {
	// Remuxing changes the MP4 container, but a stream copy must retain the encoded packets.
	return ffmpeg('-i', path, '-map', `0:${type}:0`, '-c', 'copy', '-f', 'data', 'pipe:1');
}

export function decodeBothTracks(path) {
	ffmpeg('-i', path, '-map', '0:v:0', '-map', '0:a:0', '-f', 'null', '-');
}
