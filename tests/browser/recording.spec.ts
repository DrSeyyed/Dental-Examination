import { test, expect } from '@playwright/test';

test('keeps a seekable LTR preview and pauses safely on background, mute and microphone loss', async ({
  page,
  baseURL,
}) => {
  const stamp = Date.now();
  const response = await page.request.post('/api/auth/register', {
    headers: { Origin: baseURL! },
    data: {
      firstName: 'دانشجو',
      lastName: 'ساختگی',
      englishFirstName: 'Fictional',
      englishLastName: 'Recorder',
      studentId: `MIC-${stamp}`,
      semester: '8',
      university: 'Fictional University',
      email: `mic-${stamp}@example.test`,
      mobileNumber: '09000000000',
      password: 'fictional-browser-password',
    },
  });
  expect(response.status()).toBe(201);
  await page.addInitScript(() => {
    const state = window as any;
    state.wakeRequests = 0;
    state.wakeReleases = 0;
    state.recordedBlobs = new Map();
    const createObjectURL = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      const url = createObjectURL(blob);
      if (blob instanceof Blob) state.recordedBlobs.set(url, blob);
      return url;
    };
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: {
        request: async () => {
          state.wakeRequests++;
          const lock = new EventTarget() as any;
          lock.released = false;
          lock.release = async () => {
            if (!lock.released) {
              lock.released = true;
              state.wakeReleases++;
              lock.dispatchEvent(new Event('release'));
            }
          };
          return lock;
        },
      },
    });
    const getMedia = navigator.mediaDevices.getUserMedia.bind(
      navigator.mediaDevices,
    );
    navigator.mediaDevices.getUserMedia = async (options) => {
      if (state.failCapture)
        throw new DOMException(
          'Synthetic microphone unavailable',
          'NotReadableError',
        );
      const stream = await getMedia(options);
      state.capturedMic = stream;
      return stream;
    };
    let visibility = 'visible';
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => visibility,
    });
    state.setVisibility = (value: string) => {
      visibility = value;
      document.dispatchEvent(new Event('visibilitychange'));
    };
    state.setMicMuted = (muted: boolean) => {
      const track = state.capturedMic.getAudioTracks()[0];
      Object.defineProperty(track, 'muted', {
        configurable: true,
        get: () => muted,
      });
      track.dispatchEvent(new Event(muted ? 'mute' : 'unmute'));
    };
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/examinations/new');
  await page.getByRole('button', { name: 'Start recording' }).click();
  await expect(page.locator('.recording-status')).toContainText('Recording');
  await expect(page.locator('.record-timer')).toHaveText('00:01');
  await expect
    .poll(() => page.evaluate(() => (window as any).wakeRequests))
    .toBe(1);
  await page.evaluate(() => (window as any).setVisibility('hidden'));
  await expect(page.locator('.recording-status')).toHaveText('Pause');
  await expect(page.locator('.recording-warning')).toContainText(
    'page was hidden',
  );
  await expect
    .poll(() => page.evaluate(() => (window as any).wakeReleases))
    .toBe(1);
  const pausedTime = await page.locator('.record-timer').textContent();
  // Model an actual hidden interval: it must not become recorded duration or silence.
  await page.waitForTimeout(1300);
  await expect(page.locator('.record-timer')).toHaveText(pausedTime!);
  await page.evaluate(() => (window as any).setVisibility('visible'));
  await expect(page.locator('.recording-status')).toHaveText('Pause');
  await page
    .getByRole('button', { name: 'Resume recording', exact: true })
    .click();
  await expect(page.locator('.recording-status')).toContainText('Recording');
  await expect(page.locator('.record-timer')).toHaveText('00:02');
  await page.evaluate(() => (window as any).setMicMuted(true));
  await expect(page.locator('.recording-status')).toHaveText('Pause');
  await expect(page.locator('.recording-warning')).toContainText('interrupted');
  await page
    .getByRole('button', { name: 'Resume recording', exact: true })
    .click();
  await expect(page.locator('.recording-status')).toHaveText('Pause');
  await page.evaluate(() => (window as any).setMicMuted(false));
  await page
    .getByRole('button', { name: 'Resume recording', exact: true })
    .click();
  await expect(page.locator('.recording-status')).toContainText('Recording');
  await expect(page.locator('.record-timer')).toHaveText('00:03');
  await page.evaluate(() => {
    const track = (window as any).capturedMic.getAudioTracks()[0];
    track.stop();
    track.dispatchEvent(new Event('ended'));
  });
  await expect(page.locator('.recording-warning')).toContainText(
    'microphone disconnected',
  );
  const player = page.locator('audio.audio-player');
  await expect(player).toBeVisible();
  await expect(player).toHaveCSS('direction', 'ltr');
  await expect
    .poll(() =>
      player.evaluate(
        (audio: HTMLAudioElement) =>
          Number.isFinite(audio.duration) && audio.duration > 0,
      ),
    )
    .toBe(true);
  const duration = await player.evaluate(
    (audio: HTMLAudioElement) => audio.duration,
  );
  expect(duration).toBeGreaterThan(2.5);
  expect(duration).toBeLessThan(4.2);
  const seek = duration / 2;
  await player.evaluate((audio: HTMLAudioElement, time) => {
    audio.currentTime = time;
  }, seek);
  await expect
    .poll(() => player.evaluate((audio: HTMLAudioElement) => audio.currentTime))
    .toBeCloseTo(seek, 1);
  await player.evaluate((audio: HTMLAudioElement) => audio.play());
  await expect
    .poll(() => player.evaluate((audio: HTMLAudioElement) => audio.currentTime))
    .toBeGreaterThan(seek + 0.1);
  await player.evaluate((audio: HTMLAudioElement) => audio.pause());
  const saved = await page.evaluate(async () => {
    const start = await fetch('/api/examinations/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ draftId: crypto.randomUUID() }),
    });
    const exam = await start.json();
    if (!start.ok) throw new Error(exam.error?.message);
    const audio = document.querySelector(
      'audio.audio-player',
    ) as HTMLAudioElement;
    const blob = (window as any).recordedBlobs.get(audio.src) as Blob;
    if (!blob) throw new Error('The recorded test blob is missing');
    const form = new FormData();
    form.append('audio', blob, 'fictional-capture.webm');
    form.append('consent', 'fictional');
    const uploaded = await fetch(`/api/examinations/${exam.id}/recordings`, {
      method: 'POST',
      body: form,
    });
    const recording = await uploaded.json();
    if (!uploaded.ok) throw new Error(recording.error?.message);
    return { id: recording.id, examId: exam.id };
  });
  const recordings = await (
    await page.request.get(`/api/examinations/${saved.examId}/recordings`)
  ).json();
  // Check actual FFmpeg-normalised audio, not just the preview's duration tag.
  expect(recordings.recordings[0].duration).toBeCloseTo(duration, 0);
  const range = await page.request.get(`/api/recordings/${saved.id}`, {
    headers: { Range: 'bytes=0-63' },
  });
  expect(range.status()).toBe(206);
  expect((await range.body()).length).toBe(64);
  await player.evaluate((audio: HTMLAudioElement, url) => {
    audio.src = url;
    audio.load();
  }, `/api/recordings/${saved.id}`);
  await expect
    .poll(() =>
      player.evaluate(
        (audio: HTMLAudioElement) =>
          Number.isFinite(audio.duration) && audio.duration > 0,
      ),
    )
    .toBe(true);
  const savedDuration = await player.evaluate(
    (audio: HTMLAudioElement) => audio.duration,
  );
  await player.evaluate((audio: HTMLAudioElement, time) => {
    audio.currentTime = time;
  }, savedDuration / 2);
  await expect
    .poll(() => player.evaluate((audio: HTMLAudioElement) => audio.currentTime))
    .toBeCloseTo(savedDuration / 2, 1);
  await expect
    .poll(() => page.evaluate(() => (window as any).wakeReleases))
    .toBe(3);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.screenshot({
    path: 'artifacts/recording-interruption-mobile.png',
    fullPage: true,
  });
  // A failed new capture must not silently process the previously selected recording.
  await page.goto(`/examinations/${saved.examId}`);
  await expect(
    page.getByRole('button', { name: 'Extract information', exact: true }),
  ).toBeEnabled();
  await page.evaluate(() => {
    (window as any).failCapture = true;
  });
  await page.getByRole('button', { name: 'Start recording' }).click();
  await expect(page.getByRole('alert')).toContainText(
    'Synthetic microphone unavailable',
  );
  await expect(
    page.getByRole('button', { name: 'Extract information', exact: true }),
  ).toBeDisabled();
});
