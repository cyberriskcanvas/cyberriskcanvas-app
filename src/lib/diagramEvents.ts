import type { Server } from 'socket.io';

export function emitDiagramEvent(diagramId: string, event: string, payload: unknown): void {
  (globalThis as { io?: Server }).io?.to(diagramId).emit(event, payload);
}
