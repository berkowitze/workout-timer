import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragMoveEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useMemo, useState } from "react";
import type { ExerciseMatch } from "../lib/api";
import { newId } from "../lib/id";
import { moveFor } from "../lib/moves";
import { formatSeconds, parseDuration, splitAmount, stepName, type Leaf } from "../lib/workout";
import { Buddy, BuddyAsleep } from "../ui/Buddy";
import { HowToDialog, useMatches } from "../ui/HowTo";
import { Icon } from "../ui/Icon";
import { Menu, type MenuItem } from "../ui/Menu";
import { StepTile } from "../ui/StepTile";
import { toast } from "../ui/toast";
import * as tree from "./tree";
import type { LeafNode, LoopNode, Node, Row } from "./tree";

const INDENT = 22;
const TONE = { timed: "text-work", numeric: "text-reps" } as const;

interface Props {
  nodes: Node[];
  onChange: (nodes: Node[], key?: string) => void;
  onUndo: () => void;
}

export function Editor({ nodes, onChange, onUndo }: Props) {
  const [open, setOpen] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ id: string; depth: number } | null>(null);
  const [howTo, setHowTo] = useState<ExerciseMatch | null>(null);
  const rows = useMemo(() => tree.flatten(nodes, drag?.id), [nodes, drag?.id]);
  const names = rows.flatMap(({ node }) =>
    node.type === "timed" || node.type === "numeric" ? [node.name] : []
  );
  const matchFor = useMatches(open ? [] : names);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const depthAt = (e: DragMoveEvent | DragEndEvent): number => {
    const activeId = String(e.active.id);
    const from = rows.findIndex((r) => r.node.id === activeId);
    const to = rows.findIndex((r) => r.node.id === e.over?.id);
    if (from < 0 || to < 0) return rows[from]?.depth ?? 0;
    return tree.fitDepth(
      tree.reorder(rows, from, to),
      to,
      rows[from].depth + Math.round(e.delta.x / INDENT)
    );
  };

  const add = (exercise: Leaf) => {
    const node = { ...exercise, id: newId() } as LeafNode;
    onChange([...nodes, node]);
    setOpen(node.id);
  };
  const addRounds = () => {
    const first: LeafNode = { id: newId(), type: "timed", name: "", duration: 30 };
    onChange([
      ...nodes,
      {
        id: newId(),
        type: "loop",
        rounds: 3,
        exercises: [first, { id: newId(), type: "rest", duration: 15 }],
      },
    ]);
    setOpen(first.id);
  };

  const menuFor = ({ node, parent }: Row, match: ExerciseMatch | null): MenuItem[] => [
    ...(match ? [{ label: "How to do it", onSelect: () => setHowTo(match) }] : []),
    ...(node.type === "loop"
      ? [
          {
            label: "Remove the rounds, keep exercises",
            onSelect: () => onChange(tree.unwrap(nodes, node.id)),
          },
        ]
      : [{ label: "Repeat in rounds", onSelect: () => onChange(tree.wrap(nodes, node.id)) }]),
    ...(parent
      ? [{ label: "Move out of rounds", onSelect: () => onChange(tree.moveOut(nodes, node.id)) }]
      : []),
    { label: "Duplicate", onSelect: () => onChange(tree.duplicate(nodes, node.id)) },
    {
      label: "Delete",
      danger: true,
      onSelect: () => {
        onChange(tree.remove(nodes, node.id));
        toast("Deleted", { label: "Undo", run: onUndo });
      },
    },
  ];

  return (
    <div>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={(e) => {
          const id = String(e.active.id);
          setOpen(null);
          setDrag({ id, depth: rows.find((r) => r.node.id === id)?.depth ?? 0 });
        }}
        onDragMove={(e) => setDrag({ id: String(e.active.id), depth: depthAt(e) })}
        onDragCancel={() => setDrag(null)}
        onDragEnd={(e) => {
          if (e.over)
            onChange(tree.move(nodes, String(e.active.id), String(e.over.id), depthAt(e)));
          setDrag(null);
        }}
      >
        <SortableContext items={rows.map((r) => r.node.id)} strategy={verticalListSortingStrategy}>
          <ul className="flex flex-col gap-[3px] select-none">
            {rows.map((row) => {
              const match =
                row.node.type === "timed" || row.node.type === "numeric"
                  ? matchFor(row.node.name)
                  : null;
              return (
                <RowView
                  key={row.node.id}
                  row={row}
                  depth={drag?.id === row.node.id ? drag.depth : row.depth}
                  open={open === row.node.id}
                  onOpen={(isOpen) => setOpen(isOpen ? row.node.id : null)}
                  onEdit={(next, key) =>
                    onChange(
                      tree.replace(nodes, next.id, () => [next]),
                      key
                    )
                  }
                  menu={menuFor(row, match)}
                  match={match}
                  onHowTo={setHowTo}
                />
              );
            })}
          </ul>
        </SortableContext>
      </DndContext>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          className="btn btn-soft px-3!"
          onClick={() => add({ type: "timed", name: "", duration: 30 })}
        >
          <Icon name="plus" size={18} /> Exercise
        </button>
        <button className="btn btn-soft px-3!" onClick={() => add({ type: "rest", duration: 30 })}>
          <Icon name="plus" size={18} /> Rest
        </button>
        <button className="btn btn-soft px-3!" onClick={addRounds}>
          <Icon name="plus" size={18} /> Rounds
        </button>
      </div>
      {howTo && <HowToDialog match={howTo} onClose={() => setHowTo(null)} />}
    </div>
  );
}

interface RowProps {
  row: Row;
  depth: number;
  open: boolean;
  onOpen: (open: boolean) => void;
  onEdit: (node: Node, key?: string) => void;
  menu: MenuItem[];
  match: ExerciseMatch | null;
  onHowTo: (match: ExerciseMatch) => void;
}

function RowView({ row: { node }, depth, open, onOpen, onEdit, menu, match, onHowTo }: RowProps) {
  const {
    setNodeRef,
    setActivatorNodeRef,
    attributes,
    listeners,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: node.id });
  const label = node.type === "loop" ? `${node.rounds} rounds` : stepName(node) || "New exercise";
  // A rest row is shorter than a fingertip, so its controls reach into the gaps around it.
  const reach = node.type === "rest" ? "-my-1" : "";
  return (
    <li
      ref={setNodeRef}
      style={{
        transform: CSS.Translate.toString(transform),
        transition,
        paddingLeft: depth * INDENT,
      }}
      // Rounds start a little apart, or two sets of them read as one.
      className={`group relative ${node.type === "loop" ? "not-first:pt-2" : ""} ${isDragging ? "z-10 opacity-90" : ""}`}
    >
      {Array.from({ length: depth }, (_, i) => (
        <span
          key={i}
          aria-hidden
          // Reaches up over the gap, so the bracket is one line from the rounds down.
          className="absolute -top-1 bottom-0 w-1.5 bg-ink"
          style={{ left: i * INDENT }}
        />
      ))}
      <div className={`flex items-stretch rounded-[4px] ${isDragging ? "bg-sheet" : ""}`}>
        {node.type === "loop" ? (
          <Rounds node={node} onEdit={onEdit} />
        ) : (
          <button
            className="flex min-w-0 flex-1 items-stretch gap-2 rounded-[4px] text-left hover:bg-ink/5 sm:gap-3"
            aria-expanded={open}
            onClick={() => onOpen(!open)}
          >
            <StepTile exercise={node} />
            {node.type === "rest" ? (
              <BuddyAsleep className="mx-1 size-8 self-center text-rest" />
            ) : (
              <Buddy
                move={moveFor(node.name, match?.name)}
                className={`size-10 self-center ${TONE[node.type]}`}
              />
            )}
            <span className="min-w-0 self-center">
              <span
                className={`block break-words ${node.type === "rest" ? "text-soft" : "py-0.5 font-semibold"}`}
              >
                {label}
              </span>
              {splitAmount(node).unit && (
                <span className="block text-base text-soft">{splitAmount(node).unit}</span>
              )}
              {"instruction" in node && node.instruction && !open && (
                <span className="line-clamp-2 block text-base text-soft">{node.instruction}</span>
              )}
            </span>
          </button>
        )}
        <button
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label={`Move ${label}`}
          className={`flex h-11 w-8 shrink-0 cursor-grab! touch-none items-center justify-center self-center text-soft ${reach}`}
        >
          <Icon name="grip" size={20} />
        </button>
        <div className={`self-center text-soft ${reach}`}>
          <Menu label={`More for ${label}`} items={menu} buttonClass="-mr-1 w-8!" />
        </div>
      </div>
      {open && node.type !== "loop" && (
        <LeafForm
          node={node}
          onEdit={onEdit}
          onDone={() => onOpen(false)}
          onHowTo={match ? () => onHowTo(match) : undefined}
        />
      )}
    </li>
  );
}

function Rounds({ node, onEdit }: { node: LoopNode; onEdit: RowProps["onEdit"] }) {
  const set = (rounds: number) =>
    onEdit({ ...node, rounds: Math.max(1, Math.min(500, rounds)) }, `rounds-${node.id}`);
  const button =
    "btn-icon w-9! rounded-[4px]! hover:bg-board/20! focus-visible:-outline-offset-3 focus-visible:outline-board";
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2 font-bold">
      {/* Square underneath, where the bracket comes out of it. */}
      <span className="flex shrink-0 items-center rounded-[4px] rounded-bl-none bg-ink text-board">
        <button
          className={button}
          aria-label="One round fewer"
          disabled={node.rounds <= 1}
          onClick={() => set(node.rounds - 1)}
        >
          <Icon name="minus" size={18} />
        </button>
        <span className="num min-w-7 text-center text-3xl">{node.rounds}</span>
        <button className={button} aria-label="One round more" onClick={() => set(node.rounds + 1)}>
          <Icon name="plus" size={18} />
        </button>
      </span>
      {node.rounds === 1 ? "round" : "rounds"}
    </div>
  );
}

const KINDS = [
  ["timed", "Time"],
  ["numeric", "Reps"],
  ["rest", "Rest"],
] as const;

function LeafForm({
  node,
  onEdit,
  onDone,
  onHowTo,
}: {
  node: LeafNode;
  onEdit: RowProps["onEdit"];
  onDone: () => void;
  onHowTo?: () => void;
}) {
  const name = node.type === "rest" ? "" : node.name;
  const note = node.type === "rest" ? undefined : node.instruction;
  const setKind = (type: Leaf["type"]) => {
    if (type === node.type) return;
    const duration = node.type === "numeric" ? 30 : node.duration;
    if (type === "rest") onEdit({ id: node.id, type, duration });
    else if (type === "timed") onEdit({ id: node.id, type, name, duration, instruction: note });
    else onEdit({ id: node.id, type, name, count: 10, instruction: note });
  };
  const key = (field: string) => `${field}-${node.id}`;

  return (
    <form
      className="my-1 space-y-3 rounded-xl bg-sheet p-4"
      onSubmit={(e) => {
        e.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur();
        onDone();
      }}
    >
      <div
        role="radiogroup"
        aria-label="Measured by"
        className="flex gap-1 rounded-full bg-board p-1"
      >
        {KINDS.map(([type, text]) => (
          <button
            key={type}
            type="button"
            role="radio"
            aria-checked={node.type === type}
            className={`min-h-10 flex-1 rounded-full font-bold ${node.type === type ? "bg-ink text-board" : ""}`}
            onClick={() => setKind(type)}
          >
            {text}
          </button>
        ))}
      </div>
      {node.type !== "rest" && (
        <label className="block">
          <span className="mb-1 block font-semibold">Exercise</span>
          <input
            className="field"
            autoFocus={!node.name}
            maxLength={200}
            value={node.name}
            placeholder="Push-ups"
            onChange={(e) => onEdit({ ...node, name: e.target.value }, key("name"))}
          />
        </label>
      )}
      <div className="flex gap-3">
        {node.type === "numeric" ? (
          <>
            <label className="block flex-1">
              <span className="mb-1 block font-semibold">How many</span>
              <input
                className="field"
                type="number"
                inputMode="decimal"
                min={0}
                max={1_000_000}
                step="any"
                value={node.count ?? ""}
                placeholder="Max"
                onChange={(e) => {
                  const count = Number(e.target.value);
                  onEdit(
                    { ...node, count: count > 0 ? Math.min(count, 1_000_000) : undefined },
                    key("count")
                  );
                }}
              />
            </label>
            <label className="block flex-1">
              <span className="mb-1 block font-semibold">Unit</span>
              <input
                className="field"
                maxLength={50}
                value={node.unit ?? ""}
                placeholder="Reps"
                onChange={(e) =>
                  onEdit({ ...node, unit: e.target.value || undefined }, key("unit"))
                }
              />
            </label>
          </>
        ) : (
          <DurationField
            seconds={node.duration}
            onChange={(duration) => onEdit({ ...node, duration }, key("duration"))}
          />
        )}
      </div>
      {node.type !== "rest" && (
        <label className="block">
          <span className="mb-1 block font-semibold">Note</span>
          <input
            className="field"
            maxLength={1000}
            value={node.instruction ?? ""}
            placeholder="Weight, tempo, form cue"
            onChange={(e) =>
              onEdit({ ...node, instruction: e.target.value || undefined }, key("note"))
            }
          />
        </label>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn btn-main">Done</button>
        {onHowTo && (
          <button type="button" className="btn px-3! text-soft hover:text-ink" onClick={onHowTo}>
            How to do it
          </button>
        )}
      </div>
    </form>
  );
}

function DurationField({
  seconds,
  onChange,
}: {
  seconds: number;
  onChange: (seconds: number) => void;
}) {
  const [text, setText] = useState<string | null>(null);
  const invalid = text !== null && parseDuration(text) === null;
  const step = (by: number) => {
    setText(null);
    onChange(Math.max(5, Math.min(86_400, seconds + by)));
  };
  return (
    <div className="w-full">
      <label>
        <span className="mb-1 block font-semibold">How long</span>
        <span className="flex items-center gap-1">
          <button
            type="button"
            className="btn-icon"
            aria-label="5 seconds less"
            onClick={() => step(-5)}
          >
            <Icon name="minus" size={18} />
          </button>
          <input
            className="field text-center"
            value={text ?? formatSeconds(seconds)}
            aria-invalid={invalid}
            onFocus={(e) => e.target.select()}
            onChange={(e) => {
              setText(e.target.value);
              const parsed = parseDuration(e.target.value);
              if (parsed) onChange(parsed);
            }}
            onBlur={() => setText(null)}
          />
          <button
            type="button"
            className="btn-icon"
            aria-label="5 seconds more"
            onClick={() => step(5)}
          >
            <Icon name="plus" size={18} />
          </button>
        </span>
      </label>
      {invalid && <p className="mt-1 text-soft">Try 45, 1:30 or 2 min</p>}
    </div>
  );
}
