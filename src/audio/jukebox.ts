export class JukeboxPlayer {
  private audio = new Audio();
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private source: MediaElementAudioSourceNode | null = null;
  private freq = new Uint8Array(32);
  playlist: { name: string; url: string }[] = [];
  index = 0;
  volume = Number(localStorage.getItem("kontoret.volume") ?? 0.45);

  constructor() {
    this.audio.preload = "auto";
    this.audio.volume = this.volume;
    this.audio.addEventListener("ended", () => this.next());
  }

  get playing(): boolean {
    return !this.audio.paused && !this.audio.ended;
  }

  get currentName(): string {
    return this.playlist[this.index]?.name ?? "Ingen musik endnu";
  }

  async addFiles(files: File[]): Promise<void> {
    for (const file of files) {
      if (!/\.(mp3|wav|ogg|m4a|flac)$/i.test(file.name)) continue;
      this.playlist.push({ name: file.name.replace(/\.[^.]+$/, ""), url: URL.createObjectURL(file) });
    }
    if (this.playlist.length && !this.audio.src) this.loadIndex(0);
  }

  async addUrls(items: { name: string; url: string }[]): Promise<void> {
    this.playlist.push(...items);
    if (this.playlist.length && !this.audio.src) this.loadIndex(0);
  }

  private ensureGraph(): void {
    if (this.ctx) return;
    this.ctx = new AudioContext();
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 64;
    this.source = this.ctx.createMediaElementSource(this.audio);
    this.source.connect(this.analyser);
    this.analyser.connect(this.ctx.destination);
  }

  private loadIndex(i: number): void {
    if (!this.playlist.length) return;
    this.index = (i + this.playlist.length) % this.playlist.length;
    this.audio.src = this.playlist[this.index].url;
  }

  async play(): Promise<void> {
    if (!this.playlist.length) return;
    this.ensureGraph();
    await this.ctx?.resume();
    if (!this.audio.src) this.loadIndex(this.index);
    await this.audio.play();
  }

  pause(): void {
    this.audio.pause();
  }

  toggle(): void {
    if (this.playing) this.pause();
    else void this.play();
  }

  playAt(i: number): void {
    this.loadIndex(i);
    void this.play();
  }

  next(): void {
    if (!this.playlist.length) return;
    const was = this.playing || this.audio.ended;
    this.loadIndex(this.index + 1);
    if (was) void this.play();
  }

  prev(): void {
    if (!this.playlist.length) return;
    const was = this.playing;
    this.loadIndex(this.index - 1);
    if (was) void this.play();
  }

  setVolume(v: number): void {
    this.volume = Math.min(1, Math.max(0, v));
    this.audio.volume = this.volume;
    localStorage.setItem("kontoret.volume", String(this.volume));
  }

  level(): number {
    if (!this.analyser || !this.playing) return 0.15;
    this.analyser.getByteFrequencyData(this.freq);
    let sum = 0;
    for (let i = 0; i < this.freq.length; i++) sum += this.freq[i];
    return sum / (this.freq.length * 255);
  }
}
