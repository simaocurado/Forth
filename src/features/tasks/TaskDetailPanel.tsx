import { useEffect, useRef, useState, type FormEvent } from 'react';
import { invoke } from '@tauri-apps/api/core';
import Icon from '../../components/Icon';
import TaskScheduleDialog from './TaskScheduleDialog';
import { formatDuration } from '../../lib/date';
import type { Task } from '../../types/task';

type AttachmentInfo = { id: string; name: string; mimeType: string; size: number; created: number };
type AttachmentData = { id: string; name: string; mimeType: string; bytes: number[] };
type Props = {
  task: Task;
  subtasks: Task[];
  todayDay: string;
  busy: boolean;
  onClose: () => void;
  onCreateSubtask: (parentId: string, title: string) => Promise<boolean>;
  onSetDone: (id: string, done: boolean) => Promise<boolean>;
  onSetDueDay: (id: string, day: string | null) => Promise<void>;
  onSetDueWithTime: (id: string, timestamp: number | null) => Promise<void>;
  onSetTimeEstimate: (id: string, timeEstimate: number | null) => Promise<void>;
  onSaveNotes: (id: string, notes: string) => Promise<boolean>;
  onRequestTags: (task: Task) => void;
  onRequestRepeat: (task: Task) => void;
};

export default function TaskDetailPanel({ task, subtasks, todayDay, busy, onClose, onCreateSubtask, onSetDone, onSetDueDay, onSetDueWithTime, onSetTimeEstimate, onSaveNotes, onRequestTags, onRequestRepeat }: Props) {
  const [subtaskDraft, setSubtaskDraft] = useState('');
  const [notesDraft, setNotesDraft] = useState(task.notes);
  const [estimateDraft, setEstimateDraft] = useState(task.timeEstimate !== null ? String(Math.round(task.timeEstimate / 60_000)) : '');
  const [deadline, setDeadline] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<AttachmentInfo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [calendarMode, setCalendarMode] = useState<'schedule' | 'deadline' | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => { setNotesDraft(task.notes); }, [task.id, task.notes]);
  useEffect(() => {
    setEstimateDraft(task.timeEstimate !== null ? String(Math.round(task.timeEstimate / 60_000)) : '');
  }, [task.id, task.timeEstimate]);
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [onClose]);
  useEffect(() => {
    let active = true;
    setError(null);
    Promise.all([invoke<string | null>('get_task_deadline', { taskId: task.id }), invoke<AttachmentInfo[]>('list_task_attachments', { taskId: task.id })])
      .then(([nextDeadline, nextAttachments]) => { if (active) { setDeadline(nextDeadline); setAttachments(nextAttachments); } })
      .catch((cause) => { if (active) setError(String(cause)); });
    return () => { active = false; };
  }, [task.id]);

  async function addSubtask(event: FormEvent) {
    event.preventDefault();
    if (!subtaskDraft.trim()) return;
    if (await onCreateSubtask(task.id, subtaskDraft.trim())) setSubtaskDraft('');
  }

  async function saveEstimate(event: FormEvent) {
    event.preventDefault();
    if (inactive) return;
    const raw = estimateDraft.trim();
    const minutes = raw === '' ? null : Number(raw);
    if (minutes !== null && (!Number.isFinite(minutes) || minutes < 0)) {
      setError('Indica uma estimativa válida em minutos.');
      return;
    }
    setWorking(true);
    setError(null);
    try {
      await onSetTimeEstimate(task.id, minutes === null ? null : Math.round(minutes * 60_000));
    } catch (cause) {
      setError(String(cause));
    } finally {
      setWorking(false);
    }
  }

  async function updateDeadline(day: string | null) {
    setWorking(true); setError(null);
    try { setDeadline(await invoke<string | null>('set_task_deadline', { taskId: task.id, day })); }
    catch (cause) { setError(String(cause)); throw cause; }
    finally { setWorking(false); }
  }

  async function addFiles(files: FileList | null) {
    if (!files?.length) return;
    setWorking(true); setError(null);
    try {
      for (const file of Array.from(files)) {
        if (file.size === 0 || file.size > 5_000_000) throw new Error('Cada anexo deve ter entre 1 byte e 5 MB.');
        const bytes = Array.from(new Uint8Array(await file.arrayBuffer()));
        const saved = await invoke<AttachmentInfo>('add_task_attachment', { taskId: task.id, name: file.name, mimeType: file.type || 'application/octet-stream', bytes });
        setAttachments((current) => [...current, saved]);
      }
    } catch (cause) { setError(String(cause)); }
    finally { setWorking(false); if (fileInput.current) fileInput.current.value = ''; }
  }

  async function downloadAttachment(item: AttachmentInfo) {
    setError(null);
    try {
      const attachment = await invoke<AttachmentData>('read_task_attachment', { taskId: task.id, id: item.id });
      const blob = new Blob([new Uint8Array(attachment.bytes)], { type: attachment.mimeType || 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a'); link.href = url; link.download = attachment.name; link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (cause) { setError(String(cause)); }
  }

  async function removeAttachment(item: AttachmentInfo) {
    setWorking(true); setError(null);
    try {
      await invoke<boolean>('delete_task_attachment', { taskId: task.id, id: item.id });
      setAttachments((current) => current.filter((entry) => entry.id !== item.id));
    } catch (cause) { setError(String(cause)); }
    finally { setWorking(false); }
  }

  const inactive = busy || working;
  const savedEstimateMinutes = task.timeEstimate !== null ? String(Math.round(task.timeEstimate / 60_000)) : '';
  const estimateDirty = estimateDraft.trim() !== savedEstimateMinutes;
  return <aside className="task-detail-panel" aria-label={`Detalhes de ${task.title}`}>
    <header className="task-detail-header"><div className="task-detail-heading"><span>DETALHES DA TAREFA</span><h2 title={task.title}>{task.title}</h2><small>{task.isDone ? 'Concluída' : task.dueDay === todayDay ? 'Planeada para hoje' : 'Por concluir'}</small></div><button type="button" onClick={onClose} aria-label="Fechar detalhes" title="Fechar detalhes"><Icon name="close" /></button></header>
    <div className="task-detail-scroll">
      {error && <p className="error" role="alert">{error}</p>}
      <details className="task-detail-section" open><summary><Icon name="checklist" />Subtarefas <span>{subtasks.filter((item) => item.isDone).length}/{subtasks.length}</span><Icon name="expand_more" /></summary>
        {subtasks.map((item) => <label key={item.id} className="task-detail-subtask"><input type="checkbox" checked={item.isDone} disabled={inactive} onChange={(event) => void onSetDone(item.id, event.target.checked)} /><span className={item.isDone ? 'is-done' : ''}>{item.title}</span></label>)}
        {!task.parentId && <form className="task-detail-subtask-form" onSubmit={(event) => void addSubtask(event)}><input value={subtaskDraft} disabled={inactive || task.isDone} onChange={(event) => setSubtaskDraft(event.target.value)} placeholder="Adicionar subtarefa" aria-label="Nova subtarefa" /><button type="submit" disabled={inactive || task.isDone || !subtaskDraft.trim()} aria-label="Guardar subtarefa"><Icon name="add" /></button></form>}
      </details>
      <button type="button" className="task-detail-action-row" disabled={inactive} onClick={() => setCalendarMode("schedule")}><Icon name="event" /><span>Agendar tarefa<small>{task.dueDay ?? (task.dueWithTime === null ? "Sem data" : new Date(task.dueWithTime).toLocaleDateString("pt-PT"))}</small></span><Icon name="chevron_right" /></button>
      <button type="button" className="task-detail-action-row" disabled={inactive} onClick={() => setCalendarMode("deadline")}><Icon name="flag" /><span>Definir prazo<small>{deadline ?? "Sem prazo"}</small></span><Icon name="chevron_right" /></button>
      <section className="task-detail-section"><h2><Icon name="timer" />Tempo</h2><div className="task-detail-time"><div><span>Registado</span><strong>{formatDuration(task.timeSpent)}</strong></div><div><span>Estimativa</span><strong>{task.timeEstimate === null ? 'Não definida' : formatDuration(task.timeEstimate)}</strong></div></div><form className="task-detail-estimate-form" onSubmit={(event) => void saveEstimate(event)}><label htmlFor="task-detail-estimate">Estimativa (min)</label><div className="task-detail-estimate-row"><input id="task-detail-estimate" type="number" min="0" step="5" value={estimateDraft} disabled={inactive} placeholder="Sem estimativa" onChange={(event) => setEstimateDraft(event.target.value)} /><button type="submit" disabled={inactive || !estimateDirty}>Guardar</button></div></form><p className="task-detail-hint">O tempo registado pertence a esta tarefa. Usa Play na lista para iniciar ou parar a contagem.</p></section>
      <details className="task-detail-section" open><summary><Icon name="notes" />Notas<Icon name="expand_more" /></summary><textarea rows={5} value={notesDraft} disabled={inactive} placeholder="Escreve aqui o contexto da tarefa…" onChange={(event) => setNotesDraft(event.target.value)} /><button type="button" className="task-detail-save" disabled={inactive || notesDraft === task.notes} onClick={() => void onSaveNotes(task.id, notesDraft)}>Guardar notas</button></details>
      <section className="task-detail-section"><h2><Icon name="attach_file" />Anexos <span>{attachments.length}</span></h2>{attachments.map((item) => <div className="task-detail-attachment" key={item.id}><button type="button" onClick={() => void downloadAttachment(item)} title="Guardar ficheiro">{item.name}<small>{(item.size / 1024).toFixed(1)} KB</small></button><button type="button" disabled={inactive} onClick={() => void removeAttachment(item)} aria-label={`Remover ${item.name}`}><Icon name="close" /></button></div>)}<label className="task-detail-upload"><Icon name="add" />Juntar ficheiro<input ref={fileInput} type="file" multiple disabled={inactive} onChange={(event) => void addFiles(event.target.files)} /></label><p className="task-detail-hint">Até 5 MB por ficheiro. Os anexos entram no backup Forth.</p></section>
      <section className="task-detail-section"><h2><Icon name="label" />Etiquetas</h2><div className="task-detail-tags">{task.tags.map((tag) => <span key={tag.id}>{tag.title}</span>)}</div><button type="button" onClick={() => onRequestTags(task)}>Gerir etiquetas</button></section>
      {calendarMode === "schedule" && <TaskScheduleDialog task={task} todayDay={todayDay} onClose={() => setCalendarMode(null)} onSetDueDay={onSetDueDay} onSetDueWithTime={onSetDueWithTime} onRequestRepeat={onRequestRepeat} />}
      {calendarMode === "deadline" && <TaskScheduleDialog mode="deadline" task={task} todayDay={todayDay} deadlineDay={deadline} onClose={() => setCalendarMode(null)} onSetDeadline={updateDeadline} />}
      <p className="task-detail-created">Criada em {new Date(task.created).toLocaleString('pt-PT')}</p>
    </div>
  </aside>;
}
