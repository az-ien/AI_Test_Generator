import { EventEmitter } from "node:events";
import type { ProgressEvent } from "../types.js";

class EventBus {
  private emitter = new EventEmitter();

  constructor() {
    this.emitter.setMaxListeners(100);
  }

  publish(channel: string, event: Omit<ProgressEvent, "at">): ProgressEvent {
    const payload: ProgressEvent = { ...event, at: new Date().toISOString() };
    this.emitter.emit(channel, payload);
    return payload;
  }

  subscribe(channel: string, listener: (event: ProgressEvent) => void): () => void {
    this.emitter.on(channel, listener);
    return () => this.emitter.off(channel, listener);
  }
}

export const eventBus = new EventBus();

export function scanChannel(scanId: string): string {
  return `scan:${scanId}`;
}

export function executionChannel(executionId: string): string {
  return `execution:${executionId}`;
}
