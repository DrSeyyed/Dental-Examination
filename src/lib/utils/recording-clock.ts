/** Active recording time, independent of throttled UI timers and paused intervals. */
export class RecordingClock {
  private total = 0;
  private since: number | null = null;
  private now: () => number;
  constructor(now: () => number = () => performance.now()) {
    this.now = now;
  }
  reset() {
    this.total = 0;
    this.since = null;
  }
  resume() {
    if (this.since === null) this.since = this.now();
  }
  pause() {
    if (this.since !== null) {
      this.total += Math.max(0, this.now() - this.since);
      this.since = null;
    }
  }
  elapsed() {
    return (
      this.total +
      (this.since === null ? 0 : Math.max(0, this.now() - this.since))
    );
  }
}
