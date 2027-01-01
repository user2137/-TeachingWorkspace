import WebSocket from 'ws';
import { env, isDeepgramConfigured } from '../config/env';

export interface ProviderTranscriptEvent {
  text: string;
  isFinal: boolean;
  startTimestamp: number;
  endTimestamp: number;
  speaker: string;
  language: string;
}

export interface StreamingTranscriptionProvider {
  readonly name: string;
  connect(options: {
    language: string;
    onTranscript: (evt: ProviderTranscriptEvent) => void;
    onError: (err: Error) => void;
    onClose: () => void;
  }): Promise<void>;
  sendAudio(chunk: Buffer): void;
  close(): void;
}

export class DeepgramStreamingProvider implements StreamingTranscriptionProvider {
  readonly name = 'deepgram';
  private ws: WebSocket | null = null;
  private keepAliveTimer: NodeJS.Timeout | null = null;

  async connect(options: {
    language: string;
    onTranscript: (evt: ProviderTranscriptEvent) => void;
    onError: (err: Error) => void;
    onClose: () => void;
  }): Promise<void> {
    if (!isDeepgramConfigured()) {
      throw new Error('DEEPGRAM_API_KEY is not configured on the server.');
    }

    const params = new URLSearchParams({
      model: 'nova-2',
      smart_format: 'true',
      interim_results: 'true',
      diarize: 'true',
      punctuate: 'true',
      utterances: 'true',
    });

    if (options.language && options.language !== 'multi') {
      params.set('language', options.language);
    } else {
      params.set('detect_language', 'true');
    }

    const url = `wss://api.deepgram.com/v1/listen?${params.toString()}`;

    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(url, {
        headers: {
          Authorization: `Token ${env.DEEPGRAM_API_KEY}`,
        },
      });
      this.ws = ws;

      let settled = false;

      ws.on('open', () => {
        settled = true;
        this.keepAliveTimer = setInterval(() => {
          if (this.ws?.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify({ type: 'KeepAlive' }));
          }
        }, 8000);
        resolve();
      });

      ws.on('message', (raw) => {
        try {
          const data = JSON.parse(raw.toString('utf8'));
          const alt = data?.channel?.alternatives?.[0];
          const transcriptText = (alt?.transcript || '').trim();
          if (!transcriptText) return;

          const words = Array.isArray(alt?.words) ? alt.words : [];
          const firstSpeaker =
            words.length > 0 && typeof words[0].speaker === 'number'
              ? `Speaker ${words[0].speaker + 1}`
              : 'Speaker 1';

          const startTs =
            typeof data?.start === 'number'
              ? data.start
              : words[0]?.start ?? 0;
          const duration = typeof data?.duration === 'number' ? data.duration : 0;
          const endTs =
            words.length > 0 && typeof words[words.length - 1]?.end === 'number'
              ? words[words.length - 1].end
              : startTs + duration;

          const detectedLang =
            data?.channel?.detected_language || options.language || 'en';

          options.onTranscript({
            text: transcriptText,
            isFinal: Boolean(data?.is_final),
            startTimestamp: Math.round(startTs * 100) / 100,
            endTimestamp: Math.round(endTs * 100) / 100,
            speaker: firstSpeaker,
            language: detectedLang,
          });
        } catch {
          // Ignore non-transcript control messages
        }
      });

      ws.on('error', (err) => {
        if (!settled) {
          settled = true;
          reject(err);
        } else {
          options.onError(err instanceof Error ? err : new Error(String(err)));
        }
      });

      ws.on('close', () => {
        if (this.keepAliveTimer) {
          clearInterval(this.keepAliveTimer);
          this.keepAliveTimer = null;
        }
        options.onClose();
      });
    });
  }

  sendAudio(chunk: Buffer): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(chunk);
    }
  }

  close(): void {
    if (this.keepAliveTimer) {
      clearInterval(this.keepAliveTimer);
      this.keepAliveTimer = null;
    }
    if (this.ws) {
      if (this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'CloseStream' }));
      }
      this.ws.close();
      this.ws = null;
    }
  }
}

export function createTranscriptionProvider(): StreamingTranscriptionProvider {
  // Abstracted factory for future Whisper streaming/chunked provider
  return new DeepgramStreamingProvider();
}
