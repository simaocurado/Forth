type Props = { name: string; className?: string };

export default function Icon({ name, className = '' }: Props) {
  return <span className={`material-symbol ${className}`} aria-hidden="true">{name}</span>;
}
