import { RecordingClock } from './recording-clock';

export type RecorderState =
  'idle' | 'requesting' | 'recording' | 'paused' | 'stopping' | 'stopped';
type Callbacks = {
  state: (value: RecorderState) => void;
  seconds: (value: number) => void;
  blob: (value: Blob) => void;
  warning: (message: string) => void;
  error: (message: string) => void;
  wake: (active: boolean) => void;
  level: (value: number | null, quiet: boolean) => void;
  limit: () => number;
};

/** Foreground capture with explicit interruption handling; never promises background access. */
export class BrowserRecorder {
  state: RecorderState = 'idle';
  private recorder: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private parts: Blob[] = [];
  private clock = new RecordingClock();
  private timer: ReturnType<typeof setInterval> | undefined;
  private wake: WakeLockSentinel | null = null;
  private wakeGeneration = 0;
  private context: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private samples: Float32Array<ArrayBuffer> | null = null;
  private lastSignal = 0;
  private disposed = false;
  private requestedStop = false;
  private visibility = () => {
    if (document.visibilityState !== 'visible')
      this.interrupt(
        'Recording paused because the page was hidden or the screen turned off. Your audio is preserved. Return and select Resume recording.',
      );
  };
  private pageHide = () =>
    this.interrupt(
      'The browser moved recording to the background. Your audio is preserved. Return to this page to continue.',
    );

  private callbacks: Callbacks;
  constructor(callbacks: Callbacks) {
    this.callbacks = callbacks;
    document.addEventListener('visibilitychange', this.visibility);
    document.addEventListener('freeze', this.pageHide);
    window.addEventListener('pagehide', this.pageHide);
  }
  get active() {
    return ['requesting', 'recording', 'paused', 'stopping'].includes(
      this.state,
    );
  }
  private setState(state: RecorderState) {
    this.state = state;
    if (!this.disposed) this.callbacks.state(state);
  }
  async start() {
    if (this.active || this.disposed) return;
    this.setState('requesting');
    this.callbacks.warning('');
    this.callbacks.error('');
    this.callbacks.level(null, false);
    this.clock.reset();
    this.callbacks.seconds(0);
    this.parts = [];
    this.requestedStop = false;
    try {
      if (!navigator.mediaDevices?.getUserMedia || !globalThis.MediaRecorder)
        throw new Error(
          'Recording is unavailable in this browser. Use HTTPS or upload an audio file.',
        );
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (this.disposed) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      this.stream = stream;
      if (document.visibilityState !== 'visible') {
        this.cleanup();
        this.setState('idle');
        this.callbacks.warning(
          'Keep this page visible and the screen awake to start recording.',
        );
        return;
      }
      const mime = [
        'audio/webm;codecs=opus',
        'audio/mp4',
        'audio/webm',
        'audio/ogg;codecs=opus',
      ].find((value) => MediaRecorder.isTypeSupported(value));
      const recorder = new MediaRecorder(
        stream,
        mime ? { mimeType: mime } : undefined,
      );
      this.recorder = recorder;
      for (const track of stream.getAudioTracks()) {
        track.addEventListener('mute', () =>
          this.interrupt(
            'Microphone audio was interrupted and recording paused. Select Resume recording when audio returns.',
          ),
        );
        track.addEventListener('ended', () => {
          if (this.disposed || this.requestedStop) return;
          this.callbacks.warning(
            'The microphone disconnected and recording stopped. Your audio is preserved. Play it before extracting.',
          );
          this.stop();
        });
      }
      recorder.ondataavailable = (event) => {
        if (event.data.size) this.parts.push(event.data);
      };
      recorder.onstop = () => {
        void this.finish(recorder);
      };
      recorder.onerror = () => {
        this.callbacks.warning(
          'The browser stopped recording. Your audio is preserved. Review it before extracting.',
        );
        this.stop();
      };
      recorder.start(1000);
      this.clock.resume();
      this.setState('recording');
      this.startTimer();
      void this.acquireWake();
      void this.monitor(stream);
      if (stream.getAudioTracks().some((track) => track.muted))
        this.interrupt(
          'The microphone is not sending audio. Recording paused. Resume when the microphone returns.',
        );
    } catch (error: any) {
      this.cleanup();
      this.setState('idle');
      if (!this.disposed)
        this.callbacks.error(
          error.name === 'NotAllowedError'
            ? 'Microphone permission was denied. Check your browser settings.'
            : error.message,
        );
    }
  }
  private interrupt(message: string) {
    if (this.state !== 'recording' || this.disposed) return;
    this.callbacks.warning(message);
    this.pause();
  }
  private pause() {
    this.clock.pause();
    clearInterval(this.timer);
    this.callbacks.seconds(Math.floor(this.clock.elapsed() / 1000));
    try {
      if (this.recorder?.state === 'recording') {
        this.recorder.requestData();
        this.recorder.pause();
      }
      this.setState('paused');
      this.callbacks.level(null, false);
      this.releaseWake();
    } catch {
      this.callbacks.warning(
        'Recording cannot resume. Your audio is preserved for playback and review.',
      );
      this.stop();
    }
  }
  async togglePause() {
    if (this.state === 'recording') {
      this.pause();
      return;
    }
    if (this.state !== 'paused' || !this.recorder) return;
    const tracks = this.stream?.getAudioTracks() || [];
    if (!tracks.length || tracks.some((track) => track.readyState !== 'live')) {
      this.callbacks.warning(
        'The microphone disconnected. Your audio is preserved. Start a new recording to capture more.',
      );
      this.stop();
      return;
    }
    if (
      document.visibilityState !== 'visible' ||
      tracks.some((track) => track.muted)
    ) {
      this.callbacks.warning(
        'The microphone is still not sending audio. Keep this page visible and try resuming when it returns.',
      );
      return;
    }
    try {
      if (
        this.context &&
        this.context.state !== 'running' &&
        this.context.state !== 'closed'
      )
        await this.context.resume();
      if (
        this.disposed ||
        this.state !== 'paused' ||
        document.visibilityState !== 'visible'
      )
        return;
      this.recorder.resume();
      this.clock.resume();
      this.lastSignal = performance.now();
      this.setState('recording');
      this.callbacks.warning('');
      this.startTimer();
      void this.acquireWake();
    } catch {
      this.callbacks.warning(
        'Recording could not resume. Your audio is preserved. Play it and review it.',
      );
      this.stop();
    }
  }
  stop() {
    if (!this.recorder || this.state === 'stopping' || this.state === 'stopped')
      return;
    this.requestedStop = true;
    this.clock.pause();
    clearInterval(this.timer);
    this.setState('stopping');
    this.releaseWake();
    if (this.recorder.state !== 'inactive') this.recorder.stop();
  }
  private async finish(recorder: MediaRecorder) {
    this.clock.pause();
    clearInterval(this.timer);
    if (!this.requestedStop && !this.disposed)
      this.callbacks.warning(
        'The browser interrupted recording. Your audio is preserved. Review it before extracting.',
      );
    this.setState('stopping');
    this.cleanup();
    if (this.disposed) return;
    let blob = new Blob(this.parts, {
      type: recorder.mimeType || 'audio/webm',
    });
    if (blob.size && blob.type.includes('webm')) {
      try {
        const { fixWebmDuration } = await import('@fix-webm-duration/fix');
        blob = await fixWebmDuration(blob, Math.max(1, this.clock.elapsed()), {
          logger: false,
        });
      } catch {
        this.callbacks.warning(
          'The local playback duration could not be repaired. Your audio is preserved and will play normally after upload.',
        );
      }
    }
    if (this.disposed) return;
    if (blob.size) this.callbacks.blob(blob);
    else this.callbacks.error('No audio was recorded. Try again.');
    this.callbacks.seconds(Math.floor(this.clock.elapsed() / 1000));
    this.setState('stopped');
  }
  private startTimer() {
    clearInterval(this.timer);
    this.timer = setInterval(() => {
      if (this.state !== 'recording') return;
      this.callbacks.seconds(Math.floor(this.clock.elapsed() / 1000));
      if (this.clock.elapsed() >= this.callbacks.limit() * 1000) {
        this.stop();
        return;
      }
      if (this.analyser && this.samples) {
        this.analyser.getFloatTimeDomainData(this.samples);
        const rms = Math.sqrt(
          this.samples.reduce((sum, value) => sum + value * value, 0) /
            this.samples.length,
        );
        if (rms > 0.003) this.lastSignal = performance.now();
        this.callbacks.level(
          Math.min(1, rms * 8),
          performance.now() - this.lastSignal > 6000,
        );
      }
    }, 200);
  }
  private async monitor(stream: MediaStream) {
    try {
      const Constructor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!Constructor) return;
      const context = new Constructor();
      this.context = context;
      this.analyser = context.createAnalyser();
      this.analyser.fftSize = 1024;
      this.samples = new Float32Array(this.analyser.fftSize);
      const silent = context.createGain();
      silent.gain.value = 0;
      context.createMediaStreamSource(stream).connect(this.analyser);
      this.analyser.connect(silent).connect(context.destination);
      this.lastSignal = performance.now();
      await context.resume();
      if (this.disposed || this.stream !== stream) {
        await context.close().catch(() => {});
        return;
      }
      context.addEventListener('statechange', () => {
        if (
          this.context === context &&
          context.state !== 'running' &&
          context.state !== 'closed'
        )
          this.interrupt(
            'The browser paused audio processing. Return to this page and select Resume recording.',
          );
      });
    } catch {
      if (this.stream === stream) {
        this.analyser = null;
        this.samples = null;
      }
      // Monitoring is optional; native recording and track checks remain available.
    }
  }
  private async acquireWake() {
    if (
      !('wakeLock' in navigator) ||
      this.wake ||
      this.state !== 'recording' ||
      document.visibilityState !== 'visible'
    )
      return;
    try {
      const generation = ++this.wakeGeneration;
      const lock = await navigator.wakeLock.request('screen');
      if (
        generation !== this.wakeGeneration ||
        this.disposed ||
        this.state !== 'recording' ||
        document.visibilityState !== 'visible'
      ) {
        await lock.release();
        return;
      }
      this.wake = lock;
      this.callbacks.wake(true);
      lock.addEventListener('release', () => {
        if (this.wake === lock) {
          this.wake = null;
          this.callbacks.wake(false);
        }
      });
    } catch {
      if (!this.disposed) this.callbacks.wake(false);
    }
  }
  private releaseWake() {
    this.wakeGeneration++;
    const lock = this.wake;
    this.wake = null;
    if (!this.disposed) this.callbacks.wake(false);
    if (lock && !lock.released) void lock.release().catch(() => {});
  }
  private cleanup() {
    clearInterval(this.timer);
    this.releaseWake();
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    const context = this.context;
    this.context = null;
    this.analyser = null;
    this.samples = null;
    if (context && context.state !== 'closed')
      void context.close().catch(() => {});
    if (!this.disposed) this.callbacks.level(null, false);
  }
  dispose() {
    this.disposed = true;
    document.removeEventListener('visibilitychange', this.visibility);
    document.removeEventListener('freeze', this.pageHide);
    window.removeEventListener('pagehide', this.pageHide);
    if (this.recorder?.state !== 'inactive') this.recorder?.stop();
    this.cleanup();
  }
}
