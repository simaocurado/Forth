export const TASK_DRAG_TYPE = 'application/x-forth-task';

export type DraggedTask = {
  id: string;
  title: string;
  dueWithTime?: number | null;
};

export function setDraggedTask(dataTransfer: DataTransfer, task: DraggedTask): void {
  try {
    const payload: DraggedTask = { id: task.id, title: task.title };
    if (task.dueWithTime !== undefined) payload.dueWithTime = task.dueWithTime;
    dataTransfer.setData(TASK_DRAG_TYPE, JSON.stringify(payload));
    dataTransfer.setData('text/plain', task.title);
  } catch { /* Drag data is optional if the platform blocks custom MIME types. */ }
}

export function readDraggedTask(dataTransfer: DataTransfer): DraggedTask | null {
  const raw = dataTransfer.getData(TASK_DRAG_TYPE);
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (value && typeof value === 'object' && typeof (value as { id?: unknown }).id === 'string' && typeof (value as { title?: unknown }).title === 'string') {
      const dragged: DraggedTask = { id: (value as DraggedTask).id, title: (value as DraggedTask).title };
      const dueWithTime = (value as { dueWithTime?: unknown }).dueWithTime;
      if (typeof dueWithTime === 'number' || dueWithTime === null) dragged.dueWithTime = dueWithTime;
      return dragged;
    }
  } catch { /* Ignore malformed drag payloads. */ }
  return null;
}

export function isTaskDrag(dataTransfer: DataTransfer): boolean {
  return Array.from(dataTransfer.types).includes(TASK_DRAG_TYPE);
}
