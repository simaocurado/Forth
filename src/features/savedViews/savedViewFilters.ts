import type { SavedViewSection } from '../../types/savedView';
import type { Task } from '../../types/task';

export function matchesSavedViewCriteria(task: Task, section: SavedViewSection): boolean {
  const ids = new Set(task.tags.map((tag) => tag.id));
  return (!section.isParentTasksOnly || task.parentId === null)
    && (section.projectIds.length === 0 || section.projectIds.includes(task.projectId))
    && (section.taskDoneState === 'all' || (section.taskDoneState === 'done') === task.isDone)
    && (section.scheduledState === 'all' || (section.scheduledState === 'scheduled') === (task.dueDay !== null || task.dueWithTime !== null))
    && (section.backlogState === 'all' || (section.backlogState === 'backlog') === task.isBacklog)
    && section.includedTagIds.every((id) => ids.has(id))
    && !section.excludedTagIds.some((id) => ids.has(id));
}

export function visibleSavedViewTasks(tasks: Task[], section: SavedViewSection, manualOwners: Map<string, string>): Task[] {
  const order = new Map(section.taskOrder.map((id, index) => [id, index]));
  return tasks.filter((task) => {
    const owner = manualOwners.get(task.id);
    return owner ? owner === section.id : matchesSavedViewCriteria(task, section);
  }).sort((a, b) => {
    const aIndex = order.get(a.id) ?? Number.MAX_SAFE_INTEGER;
    const bIndex = order.get(b.id) ?? Number.MAX_SAFE_INTEGER;
    return aIndex - bIndex;
  });
}
