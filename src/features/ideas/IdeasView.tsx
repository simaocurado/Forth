import { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import Icon from '../../components/Icon';
import { notePreviewText, parseInline, parseNoteBody } from './noteFormat';

type Note = { id: string; title: string; body: string; created: number; updated: number; attachmentCount: number };
type FileInfo = { id: string; name: string; mimeType: string; size: number; created: number };
type FileData = { name: string; mimeType: string; bytes: number[] };
type Layout = 'grid' | 'list';
const queues = new Map<string, Promise<unknown>>();
const date = (value: number) => new Date(value).toLocaleDateString('pt-PT', { day: 'numeric', month: 'short', year: 'numeric' });

function renderInline(text: string) {
  return parseInline(text).map((part, index) => {
    if (part.kind === 'bold') return <strong key={index}>{part.text}</strong>;
    if (part.kind === 'italic') return <em key={index}>{part.text}</em>;
    if (part.kind === 'code') return <code key={index}>{part.text}</code>;
    return <span key={index}>{part.text}</span>;
  });
}

function renderMultiline(text: string) {
  return text.split('\n').map((line, index) => (
    <span key={index}>{index > 0 && <br />}{renderInline(line)}</span>
  ));
}

function NoteReader({ body }: { body: string }) {
  const blocks = parseNoteBody(body);
  return (
    <div className="note-reader">
      {blocks.map((block, index) => {
        const key = `${block.kind}-${index}`;
        if (block.kind === 'heading') {
          const content = renderInline(block.text);
          if (block.level === 1) return <h1 key={key}>{content}</h1>;
          if (block.level === 2) return <h2 key={key}>{content}</h2>;
          return <h3 key={key}>{content}</h3>;
        }
        if (block.kind === 'paragraph') return <p key={key}>{renderMultiline(block.text)}</p>;
        if (block.kind === 'quote') return <blockquote key={key}>{renderMultiline(block.text)}</blockquote>;
        if (block.kind === 'rule') return <hr key={key} />;
        if (block.kind === 'checklist') {
          return (
            <ul className="note-checklist" key={key}>
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex} className={item.checked ? 'is-checked' : ''}>
                  <span className="note-check-box"><Icon name={item.checked ? 'check_box' : 'check_box_outline_blank'} /></span>
                  <span className="note-check-text">{renderInline(item.text)}</span>
                </li>
              ))}
            </ul>
          );
        }
        const ListTag = block.ordered ? 'ol' : 'ul';
        return (
          <ListTag key={key}>
            {block.items.map((item, itemIndex) => <li key={itemIndex}>{renderInline(item)}</li>)}
          </ListTag>
        );
      })}
    </div>
  );
}

type FormatAction = 'h1' | 'h2' | 'bold' | 'italic' | 'bullet' | 'checklist' | 'quote';

export default function IdeasView() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [files, setFiles] = useState<FileInfo[]>([]);
  const [layout, setLayout] = useState<Layout>(() => localStorage.getItem('forth-ideas-layout') === 'list' ? 'list' : 'grid');
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [mode, setMode] = useState<'write' | 'read'>('write');
  const fileInput = useRef<HTMLInputElement>(null);
  const bodyInputRef = useRef<HTMLTextAreaElement>(null);
  const draft = useRef<Note | null>(null);
  const saved = useRef<Record<string, string>>({});
  const timer = useRef<number | null>(null);
  const selectedRef = useRef<string | null>(null);

  function persist(note: Note) {
    const signature = JSON.stringify([note.title, note.body]);
    if (signature === saved.current[note.id]) return queues.get(note.id) ?? Promise.resolve();
    setStatus('A guardar…');
    const next = (queues.get(note.id) ?? Promise.resolve()).catch(() => {}).then(async () => {
      const result = await invoke<Note>('save_idea_note', { id: note.id, title: note.title.trim() || 'Sem título', body: note.body });
      saved.current[note.id] = signature;
      setNotes((current) => current.map((item) => item.id === note.id && item.title === note.title && item.body === note.body ? { ...item, updated: result.updated } : item));
      if (selectedRef.current === note.id && draft.current && JSON.stringify([draft.current.title, draft.current.body]) === signature) setStatus('Tudo guardado');
    }).catch((cause) => { setError(String(cause)); setStatus('Erro ao guardar'); });
    queues.set(note.id, next);
    void next.then(() => { if (queues.get(note.id) === next) queues.delete(note.id); });
    return next;
  }
  function flush() {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    if (draft.current) void persist(draft.current);
  }

  useEffect(() => {
    let active = true;
    Promise.all([...queues.values()]).then(() => invoke<Note[]>('list_idea_notes')).then((items) => {
      if (!active) return;
      setNotes(items);
      saved.current = Object.fromEntries(items.map((item) => [item.id, JSON.stringify([item.title, item.body])]));
    }).catch((cause) => { if (active) setError(String(cause)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; flush(); };
  }, []);

  useEffect(() => {
    if (!selectedId) { setFiles([]); return; }
    let active = true;
    setFiles([]);
    invoke<FileInfo[]>('list_idea_note_attachments', { noteId: selectedId })
      .then((items) => { if (active) setFiles(items); })
      .catch((cause) => { if (active) setError(String(cause)); });
    return () => { active = false; };
  }, [selectedId]);

  const selected = notes.find((item) => item.id === selectedId) ?? null;
  function open(note: Note) {
    flush(); draft.current = note; selectedRef.current = note.id;
    setSelectedId(note.id); setConfirmDelete(false); setMode('write');
    setStatus(saved.current[note.id] === JSON.stringify([note.title, note.body]) ? 'Tudo guardado' : 'A guardar…');
    setError(null);
  }
  function close() {
    flush(); draft.current = null; selectedRef.current = null;
    setSelectedId(null); setConfirmDelete(false); setMode('write'); setError(null);
  }
  function change(patch: Partial<Pick<Note, 'title' | 'body'>>) {
    if (!draft.current) return;
    const next = { ...draft.current, ...patch, updated: Date.now() };
    draft.current = next;
    setNotes((current) => current.map((item) => item.id === next.id ? next : item));
    setStatus('Por guardar');
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { void persist(next); }, 650);
  }
  function applyFormat(action: FormatAction) {
    if (!draft.current) return;
    const source = draft.current.body;
    const textarea = bodyInputRef.current;
    const start = textarea?.selectionStart ?? source.length;
    const end = textarea?.selectionEnd ?? source.length;
    let next = source;
    let nextStart = start;
    let nextEnd = end;
    if (action === 'bold' || action === 'italic') {
      const marker = action === 'bold' ? '**' : '*';
      if (start === end) {
        const placeholder = action === 'bold' ? 'negrito' : 'itálico';
        next = `${source.slice(0, start)}${marker}${placeholder}${marker}${source.slice(end)}`;
        nextStart = start + marker.length;
        nextEnd = nextStart + placeholder.length;
      } else {
        const selectedText = source.slice(start, end);
        next = `${source.slice(0, start)}${marker}${selectedText}${marker}${source.slice(end)}`;
        nextStart = start + marker.length;
        nextEnd = nextStart + selectedText.length;
      }
    } else {
      const lineStart = source.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
      const newlineAfter = source.indexOf('\n', end);
      const lineEnd = newlineAfter === -1 ? source.length : newlineAfter;
      const block = source.slice(lineStart, lineEnd);
      const lines = block.split('\n');
      const config = action === 'h1' ? { prefix: '# ', strip: /^#{1,3}\s+/ }
        : action === 'h2' ? { prefix: '## ', strip: /^#{1,3}\s+/ }
          : action === 'quote' ? { prefix: '> ', strip: /^>\s?/ }
            : action === 'checklist' ? { prefix: '- [ ] ', strip: /^- (?:\[[ xX]\] )?/ }
              : { prefix: '- ', strip: /^- (?:\[[ xX]\] )?/ };
      const allHave = lines.every((line) => line.startsWith(config.prefix));
      const replacement = lines.map((line) => {
        const stripped = line.replace(config.strip, '');
        return allHave ? stripped : `${config.prefix}${stripped}`;
      }).join('\n');
      next = source.slice(0, lineStart) + replacement + source.slice(lineEnd);
      if (start === end) {
        const offset = start - lineStart;
        const firstLineDelta = (replacement.split('\n')[0]?.length ?? 0) - (lines[0]?.length ?? 0);
        nextStart = lineStart + Math.max(0, Math.min(replacement.length, offset + firstLineDelta));
        nextEnd = nextStart;
      } else {
        const delta = replacement.length - block.length;
        nextStart = Math.max(0, Math.min(next.length, start + delta));
        nextEnd = Math.max(nextStart, Math.min(next.length, end + delta));
      }
    }
    change({ body: next });
    requestAnimationFrame(() => {
      const element = bodyInputRef.current;
      if (!element) return;
      element.focus();
      element.setSelectionRange(Math.min(nextStart, next.length), Math.min(nextEnd, next.length));
    });
  }

  async function create() {
    setWorking(true); setError(null);
    try {
      const note = await invoke<Note>('create_idea_note');
      setNotes((current) => [note, ...current]);
      saved.current[note.id] = JSON.stringify([note.title, note.body]);
      open(note);
    } catch (cause) { setError(String(cause)); }
    finally { setWorking(false); }
  }
  async function remove() {
    if (!selected) return;
    setWorking(true); setError(null);
    try {
      flush();
      await queues.get(selected.id);
      await invoke<boolean>('delete_idea_note', { id: selected.id });
      setNotes((current) => current.filter((item) => item.id !== selected.id));
      draft.current = null; selectedRef.current = null;
      setSelectedId(null); setConfirmDelete(false);
    } catch (cause) { setError(String(cause)); }
    finally { setWorking(false); }
  }
  function chooseLayout(next: Layout) {
    setLayout(next);
    localStorage.setItem('forth-ideas-layout', next);
  }
  async function addFiles(input: FileList | null) {
    if (!input?.length || !selectedId) return;
    const noteId = selectedId;
    setWorking(true); setError(null);
    try {
      for (const file of Array.from(input)) {
        if (file.size === 0 || file.size > 5_000_000) throw new Error('Cada ficheiro deve ter entre 1 byte e 5 MB.');
        const bytes = Array.from(new Uint8Array(await file.arrayBuffer()));
        const item = await invoke<FileInfo>('add_idea_note_attachment', { noteId, name: file.name, mimeType: file.type || 'application/octet-stream', bytes });
        setFiles((current) => [item, ...current]);
        setNotes((current) => current.map((note) => note.id === noteId ? { ...note, attachmentCount: note.attachmentCount + 1, updated: item.created } : note));
      }
    } catch (cause) { setError(String(cause)); }
    finally { setWorking(false); if (fileInput.current) fileInput.current.value = ''; }
  }
  async function download(file: FileInfo) {
    setError(null);
    try {
      const data = await invoke<FileData>('read_idea_attachment', { id: file.id });
      const url = URL.createObjectURL(new Blob([new Uint8Array(data.bytes)], { type: data.mimeType || 'application/octet-stream' }));
      const link = document.createElement('a'); link.href = url; link.download = data.name; link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (cause) { setError(String(cause)); }
  }
  async function removeFile(file: FileInfo) {
    if (!selectedId) return;
    const noteId = selectedId;
    setWorking(true); setError(null);
    try {
      await invoke<boolean>('delete_idea_note_attachment', { noteId, id: file.id });
      setFiles((current) => current.filter((item) => item.id !== file.id));
      setNotes((current) => current.map((note) => note.id === noteId ? { ...note, attachmentCount: Math.max(0, note.attachmentCount - 1), updated: Date.now() } : note));
    } catch (cause) { setError(String(cause)); }
    finally { setWorking(false); }
  }

  return <section className="ideas-view" aria-label="Notas">
    {error && <p className="error" role="alert">{error}</p>}
    {!selected ? <>
      <header className="ideas-page-head"><div><p className="ideas-eyebrow">O teu espaço</p><h2>Notas</h2><p>Guarda pensamentos, rascunhos e ficheiros. Volta a cada nota quando quiseres.</p></div><button className="ideas-primary" type="button" onClick={() => void create()} disabled={loading || working}><Icon name="add" /> Nova nota</button></header>
      <div className="ideas-toolbar"><span>{loading ? 'A carregar…' : `${notes.length} ${notes.length === 1 ? 'nota' : 'notas'}`}</span><div className="ideas-layout-toggle" role="group" aria-label="Apresentação das notas"><button type="button" aria-label="Ver em grelha" aria-pressed={layout === 'grid'} className={layout === 'grid' ? 'active' : ''} onClick={() => chooseLayout('grid')}><Icon name="grid_view" /></button><button type="button" aria-label="Ver em lista" aria-pressed={layout === 'list'} className={layout === 'list' ? 'active' : ''} onClick={() => chooseLayout('list')}><Icon name="view_list" /></button></div></div>
      {!loading && notes.length === 0 ? <div className="ideas-empty"><span><Icon name="notes" /></span><h3>As tuas notas começam aqui</h3><p>Cria uma nota para escrever sem estrutura e guardar os ficheiros relacionados.</p><button className="ideas-primary" type="button" onClick={() => void create()} disabled={working}><Icon name="add" /> Criar primeira nota</button></div> : <div className={`ideas-collection ${layout}`}>{[...notes].sort((a, b) => b.updated - a.updated).map((note) => <button type="button" className="ideas-card" key={note.id} onClick={() => open(note)}><div className="ideas-card-preview"><span className="ideas-card-glyph"><Icon name="description" /></span><strong>{note.title}</strong><p>{notePreviewText(note.body) || 'Começa a escrever nesta nota…'}</p></div><div className="ideas-card-meta"><strong>{note.title}</strong><span>{date(note.updated)}</span>{note.attachmentCount > 0 && <small><Icon name="attach_file" />{note.attachmentCount}</small>}</div></button>)}</div>}
    </> : <>
      <div className="ideas-detail-nav"><button type="button" onClick={close}><Icon name="arrow_back" /> Todas as notas</button><span role="status">{status}</span></div>
      <div className="ideas-detail"><div className="ideas-detail-top"><input aria-label="Título da nota" placeholder="Título da nota" maxLength={140} value={selected.title} onFocus={(event) => { if (selected.title === 'Sem título') event.target.select(); }} onChange={(event) => change({ title: event.target.value })} onBlur={() => { if (!draft.current?.title.trim()) change({ title: 'Sem título' }); flush(); }} /><span>Atualizada em {date(selected.updated)}</span></div><div className="notes-editor-toolbar" role="toolbar" aria-label="Formatação da nota">
          <div className="notes-format-actions">
            <button type="button" className="notes-format-button" aria-label="Título" title="Título (#)" onMouseDown={(event) => event.preventDefault()} onClick={() => applyFormat('h1')}>H1</button>
            <button type="button" className="notes-format-button" aria-label="Subtítulo" title="Subtítulo (##)" onMouseDown={(event) => event.preventDefault()} onClick={() => applyFormat('h2')}>H2</button>
            <span className="notes-format-separator" aria-hidden="true" />
            <button type="button" className="notes-format-button" aria-label="Negrito" title="Negrito (Ctrl/Cmd+B)" onMouseDown={(event) => event.preventDefault()} onClick={() => applyFormat('bold')}><strong>B</strong></button>
            <button type="button" className="notes-format-button" aria-label="Itálico" title="Itálico (Ctrl/Cmd+I)" onMouseDown={(event) => event.preventDefault()} onClick={() => applyFormat('italic')}><em>I</em></button>
            <span className="notes-format-separator" aria-hidden="true" />
            <button type="button" className="notes-format-button" aria-label="Lista com marcadores" title="Lista com marcadores" onMouseDown={(event) => event.preventDefault()} onClick={() => applyFormat('bullet')}><Icon name="format_list_bulleted" /></button>
            <button type="button" className="notes-format-button" aria-label="Lista de tarefas" title="Lista de tarefas" onMouseDown={(event) => event.preventDefault()} onClick={() => applyFormat('checklist')}><Icon name="checklist" /></button>
            <button type="button" className="notes-format-button" aria-label="Citação" title="Citação" onMouseDown={(event) => event.preventDefault()} onClick={() => applyFormat('quote')}><Icon name="format_quote" /></button>
          </div>
          <div className="notes-mode-toggle" role="group" aria-label="Modo da nota">
            <button type="button" className={mode === 'write' ? 'active' : ''} aria-pressed={mode === 'write'} onClick={() => { setMode('write'); requestAnimationFrame(() => bodyInputRef.current?.focus()); }}><Icon name="edit" />Escrever</button>
            <button type="button" className={mode === 'read' ? 'active' : ''} aria-pressed={mode === 'read'} onClick={() => { flush(); setMode('read'); }}><Icon name="visibility" />Ler</button>
          </div>
        </div>
        {mode === 'write' ? (
          <textarea
            ref={bodyInputRef}
            aria-label="Texto da nota"
            placeholder="Escreve livremente nesta nota… Usa a barra acima ou # Título, ## Subtítulo, - lista e - [ ] tarefa."
            maxLength={1_000_000}
            value={selected.body}
            onChange={(event) => change({ body: event.target.value })}
            onKeyDown={(event) => {
              if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
              const key = event.key.toLowerCase();
              if (key === 'b') { event.preventDefault(); applyFormat('bold'); }
              else if (key === 'i') { event.preventDefault(); applyFormat('italic'); }
            }}
            onBlur={flush}
          />
        ) : selected.body.trim() ? (
          <NoteReader body={selected.body} />
        ) : (
          <div className="note-reader-empty">
            <Icon name="notes" />
            <p>Esta nota ainda está vazia.</p>
            <button type="button" onClick={() => { setMode('write'); requestAnimationFrame(() => bodyInputRef.current?.focus()); }}>Começar a escrever</button>
          </div>
        )}</div>
      <div className="ideas-files"><div className="ideas-files-head"><div><h3>Anexos</h3><span>{files.length ? `${files.length} ${files.length === 1 ? 'ficheiro' : 'ficheiros'}` : 'Ficheiros desta nota'}</span></div><label className="ideas-upload"><Icon name="attach_file" /> Juntar ficheiros<input ref={fileInput} type="file" multiple disabled={working} onChange={(event) => void addFiles(event.target.files)} /></label></div>{files.length > 0 && <ul>{files.map((file) => <li key={file.id}><span className="ideas-file-icon"><Icon name="description" /></span><button type="button" className="ideas-file-name" onClick={() => void download(file)}><strong>{file.name}</strong><small>{(file.size / 1024).toFixed(1)} KB · {date(file.created)}</small></button><button type="button" className="ideas-file-remove" onClick={() => void removeFile(file)} disabled={working} title="Remover ficheiro" aria-label={`Remover ${file.name}`}><Icon name="close" /></button></li>)}</ul>}<p>Até 5 MB por ficheiro. A nota e os anexos entram no backup Forth.</p></div>
      <div className="ideas-delete-area">{confirmDelete ? <div role="group" aria-label="Confirmar eliminação"><span>Eliminar esta nota e todos os anexos?</span><button type="button" onClick={() => setConfirmDelete(false)}>Cancelar</button><button type="button" className="danger" disabled={working} onClick={() => void remove()}>Eliminar nota</button></div> : <button type="button" onClick={() => setConfirmDelete(true)}><Icon name="delete" /> Eliminar nota</button>}</div>
    </>}
  </section>;
}
