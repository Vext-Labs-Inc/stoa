import React from "react";

type BadgeVariant =
  | "ok"
  | "error"
  | "warn"
  | "skip"
  | "pending"
  | "running"
  | "amber"
  | "l0"
  | "l1"
  | "l2"
  | "l3"
  | "l4";

interface BadgeProps {
  variant?: BadgeVariant;
  children: React.ReactNode;
  style?: React.CSSProperties;
}

export function Badge({ variant = "pending", children, style }: BadgeProps) {
  return (
    <span className={`badge badge-${variant}`} style={style}>
      {children}
    </span>
  );
}

export function KindChip({ kind }: { kind: string }) {
  return <span className={`kind-chip kind-${kind}`}>{kind}</span>;
}
