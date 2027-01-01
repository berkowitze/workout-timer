import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "./Icon";

/** A modal. The browser's own <dialog> handles focus, Escape and the backdrop. */
export function Dialog({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      className={`w-[calc(100vw-2rem)] ${wide ? "max-w-3xl" : "max-w-md"} max-h-[90dvh] overflow-auto rounded-2xl bg-sheet text-ink shadow-[0_12px_48px_rgb(0_0_0/0.35)] backdrop:bg-black/60`}
    >
      <div className="p-5 sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 className="pt-2 text-2xl">{title}</h2>
          <button className="btn-icon -mr-2" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
