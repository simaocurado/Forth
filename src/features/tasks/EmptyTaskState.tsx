import Icon from '../../components/Icon';

type Props = {
  title: string;
  description: string;
  onAdd: () => void;
};

export default function EmptyTaskState({ title, description, onAdd }: Props) {
  return (
    <div className="today-empty empty-task-state">
      <div className="today-empty-orb" aria-hidden="true" />
      <h2>{title}</h2>
      <p>{description}</p>
      <button type="button" onClick={onAdd}><Icon name="add" />Adicione mais</button>
    </div>
  );
}
