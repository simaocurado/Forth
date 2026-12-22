import type { CSSProperties } from 'react';

type Props = { name: string; className?: string; style?: CSSProperties };

export default function Icon({ name, className = '', style }: Props) {
  return <span className={`material-symbol ${className}`} style={style} aria-hidden="true">{name}</span>;
}
