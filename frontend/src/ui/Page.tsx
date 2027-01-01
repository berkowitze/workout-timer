import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router";
import { Buddy } from "./Buddy";

/** Every page starts on the logo's left edge, however wide its content is. */
export function Page({
  width = "max-w-2xl",
  className = "pb-16",
  children,
}: {
  width?: "max-w-sm" | "max-w-2xl" | "max-w-none";
  className?: string;
  children: ReactNode;
}) {
  const { pathname } = useLocation();
  return (
    <div className={`mx-auto max-w-4xl px-4 pt-6 sm:pt-10 ${className}`}>
      <div className={width}>{children}</div>
      {pathname !== "/privacy" && (
        <footer className="mt-12">
          <Link className="link inline-flex min-h-11 items-center text-soft" to="/privacy">
            Privacy
          </Link>
        </footer>
      )}
    </div>
  );
}

export function BottomBar({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-20 border-t-2 border-line bg-board pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto max-w-4xl px-4 py-3">
        <div className="flex max-w-2xl gap-2">{children}</div>
      </div>
    </div>
  );
}

/** For when there is nothing to show yet. */
export function Resting({ children }: { children: ReactNode }) {
  return (
    <div className="mt-8">
      <Buddy move="asleep" className="mb-3 size-24 text-rest" />
      {children}
    </div>
  );
}

/** The outline of what is coming. Quick loads never show it. */
export function Loading({ children }: { children: ReactNode }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 250);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <div role="status">
      <span className="sr-only">Loading</span>
      {slow && <div aria-hidden>{children}</div>}
    </div>
  );
}

/** One placeholder bar. Give it a width and height. */
export function Bar({ className }: { className: string }) {
  return <span className={`block rounded-[4px] bg-line ${className}`} />;
}
